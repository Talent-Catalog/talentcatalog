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

package org.tctalent.server.integration.scheduling;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.sql.Timestamp;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import net.javacrumbs.shedlock.core.LockProvider;
import net.javacrumbs.shedlock.provider.jdbctemplate.JdbcTemplateLockProvider;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.aop.framework.Advised;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.util.ClassUtils;
import org.tctalent.server.casi.core.scheduler.ResourceExpiryScheduler;
import org.tctalent.server.casi.domain.persistence.ServiceResourceRepository;
import org.tctalent.server.integration.helper.BaseDBIntegrationTest;
import org.tctalent.server.repository.db.read.cache.CandidateRedisCache;

/**
 * Checks that ShedLock is wired into the running application: scheduled beans are wrapped by the
 * ShedLock proxy, locks are kept in the shedlock table, and two concurrent invocations of a
 * protected job run its body only once - as happens when two instances of the server fire the same
 * job. See also {@code ScheduledJobLockTest}, which checks the @SchedulerLock annotations.
 * <p>
 * {@link ResourceExpiryScheduler} is used as the protected job because it only touches the
 * database. Its repository is mocked, so the test makes no external calls.
 * </p>
 */
@SpringBootTest
class ScheduledJobLockIntegrationTest extends BaseDBIntegrationTest {

    private static final String LOCK_NAME = "ServiceResource_Expire";

    /** lockAtMostFor and lockAtLeastFor of ResourceExpiryScheduler.markResourcesAsExpired */
    private static final Duration LOCK_DURATION = Duration.ofHours(23);

    private static final long TIMEOUT_SECONDS = 30;

    @MockitoBean
    private CandidateRedisCache candidateRedisCache;

    @MockitoBean
    private ServiceResourceRepository serviceResourceRepository;

    @Autowired private ApplicationContext applicationContext;
    @Autowired private LockProvider lockProvider;
    @Autowired private ResourceExpiryScheduler resourceExpiryScheduler;
    @Autowired private JdbcTemplate jdbcTemplate;

    @BeforeEach
    @AfterEach
    void deleteLock() {
        jdbcTemplate.update("delete from shedlock where name = ?", LOCK_NAME);
    }

    @Test
    @DisplayName("locks are stored in the database")
    void lockProviderIsJdbc() {
        assertThat(lockProvider).isInstanceOf(JdbcTemplateLockProvider.class);
    }

    @Test
    @DisplayName("every bean with a scheduled method is wrapped by the ShedLock proxy")
    void scheduledBeansAreShedLockProxies() {
        List<String> scheduledBeans = new ArrayList<>();
        List<String> unproxied = new ArrayList<>();
        for (String beanName : applicationContext.getBeanDefinitionNames()) {
            Class<?> type = applicationContext.getType(beanName, false);
            if (type == null || !hasScheduledMethod(ClassUtils.getUserClass(type))) {
                continue;
            }
            scheduledBeans.add(beanName);
            if (!isShedLockProxy(applicationContext.getBean(beanName))) {
                unproxied.add(beanName);
            }
        }

        assertThat(scheduledBeans).isNotEmpty();
        assertThat(unproxied).as("scheduled beans without the ShedLock advisor").isEmpty();
    }

    @Test
    @DisplayName("concurrent invocations of a protected job run its body once and write a lock")
    void concurrentInvocationsRunOnce() throws Exception {
        CountDownLatch entered = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        when(serviceResourceRepository.findExpirable(any(), any())).thenAnswer(invocation -> {
            entered.countDown();
            release.await(TIMEOUT_SECONDS, TimeUnit.SECONDS);
            return List.of();
        });

        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            //First invocation takes the lock and blocks inside the job body
            Future<?> first = executor.submit(resourceExpiryScheduler::markResourcesAsExpired);
            assertThat(entered.await(TIMEOUT_SECONDS, TimeUnit.SECONDS))
                .as("first invocation entered the job body").isTrue();

            //Second invocation, while the first still holds the lock, should skip the body
            Future<?> second = executor.submit(resourceExpiryScheduler::markResourcesAsExpired);
            second.get(TIMEOUT_SECONDS, TimeUnit.SECONDS);
            assertThat(first.isDone()).as("first invocation still running").isFalse();

            release.countDown();
            first.get(TIMEOUT_SECONDS, TimeUnit.SECONDS);
        } finally {
            release.countDown();
            executor.shutdownNow();
        }

        verify(serviceResourceRepository, times(1)).findExpirable(any(), any());

        Map<String, Object> lock = jdbcTemplate.queryForMap(
            "select locked_at, lock_until, locked_by from shedlock where name = ?", LOCK_NAME);
        assertThat((String) lock.get("locked_by")).isNotBlank();
        //lockAtLeastFor keeps the lock after the job has finished
        Duration held = Duration.between(
            ((Timestamp) lock.get("locked_at")).toInstant(),
            ((Timestamp) lock.get("lock_until")).toInstant());
        assertThat(held).isCloseTo(LOCK_DURATION, Duration.ofMinutes(1));
    }

    private static boolean hasScheduledMethod(Class<?> type) {
        return Arrays.stream(type.getDeclaredMethods())
            .anyMatch(method -> AnnotatedElementUtils.hasAnnotation(method, Scheduled.class));
    }

    private static boolean isShedLockProxy(Object bean) {
        //The ShedLock advisor class is package-private, so match on its package
        return bean instanceof Advised advised && Arrays.stream(advised.getAdvisors())
            .anyMatch(advisor -> advisor.getClass().getName().startsWith("net.javacrumbs.shedlock"));
    }
}
