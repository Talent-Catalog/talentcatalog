/*
 * Copyright (c) 2026 Talent Catalog.
 *
 * This program is free software: you can redistribute it and/or modify it under
 * the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or any later version.
 *
 * This program is distributed in the hope that it will be useful, but WITHOUT
 * ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or
 * FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public License
 * for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program. If not, see https://www.gnu.org/licenses/.
 */

package org.tctalent.server.scheduling;

import static org.assertj.core.api.Assertions.assertThat;

import java.lang.reflect.Method;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.AnnotatedBeanDefinition;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.util.ClassUtils;

/**
 * Checks that every {@code @Scheduled} method in the server is protected by a ShedLock
 * {@code @SchedulerLock} with a unique name and sensible lock durations.
 * <p>
 * Production runs more than one instance of the server, and ShedLock is what stops each scheduled
 * job running on every instance. The classpath is scanned directly (no Spring context) so that
 * jobs in beans which are not created in the test profile are checked too.
 * </p>
 * <p>
 * Lock names are pinned in {@link #EXPECTED_LOCK_NAMES}: renaming a lock means instances running
 * the old and new code take different locks during a rolling deploy, so a job could run twice.
 * Update the set deliberately when adding, removing or renaming a scheduled job.
 * </p>
 */
class ScheduledJobLockTest {

    private static final String BASE_PACKAGE = "org.tctalent.server";

    /** Width of the shedlock.name column */
    private static final int MAX_LOCK_NAME_LENGTH = 64;

    private static final Set<String> EXPECTED_LOCK_NAMES = Set.of(
        "BackgroundProcessingService_processPotentialDuplicateCandidates",
        "CandidateOppSyncFromSalesforce",
        "CouponSchedulerTask_markCouponsAsExpired",
        "DuolingoSchedulerTask_updateCandidateExams",
        "JobOppSyncFromSalesforce",
        "NotificationService_scheduledNotifyOfChatsWithNewPosts",
        "SavedSearchService_notifySearchWatchers",
        "ServiceResource_Expire",
        "UserService_searchStaffNotUsingMfa");

    private static List<Method> scheduledMethods;

    @BeforeAll
    static void findScheduledMethods() throws ClassNotFoundException {
        scheduledMethods = new ArrayList<>();
        for (Class<?> clazz : classesWithScheduledMethods()) {
            for (Method method : clazz.getDeclaredMethods()) {
                if (AnnotatedElementUtils.hasAnnotation(method, Scheduled.class)) {
                    scheduledMethods.add(method);
                }
            }
        }
    }

    @Test
    @DisplayName("scheduled methods are found")
    void scheduledMethodsAreFound() {
        //Guards against the scan silently finding nothing, which would make the other tests pass
        assertThat(scheduledMethods).hasSameSizeAs(EXPECTED_LOCK_NAMES);
    }

    @Test
    @DisplayName("every scheduled method has a @SchedulerLock")
    void everyScheduledMethodHasSchedulerLock() {
        List<String> unlocked = scheduledMethods.stream()
            .filter(method -> schedulerLock(method) == null)
            .map(ScheduledJobLockTest::describe)
            .toList();

        assertThat(unlocked).as("@Scheduled methods without @SchedulerLock").isEmpty();
    }

    @Test
    @DisplayName("lock names are unique and fit the shedlock table")
    void lockNamesAreUnique() {
        Map<String, List<String>> methodsByLockName = new HashMap<>();
        for (Method method : lockedMethods()) {
            methodsByLockName
                .computeIfAbsent(schedulerLock(method).name(), name -> new ArrayList<>())
                .add(describe(method));
        }

        assertThat(methodsByLockName.keySet()).allSatisfy(name ->
            assertThat(name).isNotBlank().hasSizeLessThanOrEqualTo(MAX_LOCK_NAME_LENGTH));

        Map<String, List<String>> shared = methodsByLockName.entrySet().stream()
            .filter(entry -> entry.getValue().size() > 1)
            .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
        assertThat(shared).as("lock names used by more than one method").isEmpty();
    }

    @Test
    @DisplayName("lock names have not changed")
    void lockNamesHaveNotChanged() {
        Set<String> names = lockedMethods().stream()
            .map(method -> schedulerLock(method).name())
            .collect(Collectors.toSet());

        assertThat(names).isEqualTo(EXPECTED_LOCK_NAMES);
    }

    @Test
    @DisplayName("lock durations are explicit and sensible")
    void lockDurationsAreSensible() {
        assertThat(lockedMethods()).allSatisfy(method -> {
            SchedulerLock lock = schedulerLock(method);
            //An empty lockAtMostFor falls back to the PT30S default, which is too short for our jobs
            Duration atMost = Duration.parse(lock.lockAtMostFor());
            Duration atLeast = Duration.parse(lock.lockAtLeastFor());

            assertThat(atMost).as("%s lockAtMostFor", describe(method)).isPositive();
            assertThat(atLeast).as("%s lockAtLeastFor", describe(method))
                .isGreaterThanOrEqualTo(Duration.ZERO)
                .isLessThanOrEqualTo(atMost);
        });
    }

    private static List<Class<?>> classesWithScheduledMethods() throws ClassNotFoundException {
        ClassPathScanningCandidateComponentProvider scanner =
            new ClassPathScanningCandidateComponentProvider(false) {
                @Override
                protected boolean isCandidateComponent(AnnotatedBeanDefinition beanDefinition) {
                    return true;
                }
            };
        scanner.addIncludeFilter((reader, factory) ->
            reader.getAnnotationMetadata().hasAnnotatedMethods(Scheduled.class.getName()));

        List<Class<?>> classes = new ArrayList<>();
        for (BeanDefinition candidate : scanner.findCandidateComponents(BASE_PACKAGE)) {
            classes.add(ClassUtils.forName(candidate.getBeanClassName(), null));
        }
        return classes;
    }

    private static List<Method> lockedMethods() {
        return scheduledMethods.stream().filter(method -> schedulerLock(method) != null).toList();
    }

    private static SchedulerLock schedulerLock(Method method) {
        return AnnotatedElementUtils.findMergedAnnotation(method, SchedulerLock.class);
    }

    private static String describe(Method method) {
        return method.getDeclaringClass().getSimpleName() + "." + method.getName();
    }
}
