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

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import javax.sql.DataSource;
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
import org.tctalent.server.casi.domain.model.ResourceStatus;
import org.tctalent.server.casi.domain.model.ResourceType;
import org.tctalent.server.casi.domain.model.ServiceCode;
import org.tctalent.server.casi.domain.model.ServiceProvider;
import org.tctalent.server.casi.domain.persistence.ServiceResourceEntity;
import org.tctalent.server.casi.domain.persistence.ServiceResourceRepository;
import org.tctalent.server.integration.helper.BaseDBIntegrationTest;
import org.tctalent.server.integration.helper.FreshDatabase;
import org.tctalent.server.repository.db.read.cache.CandidateRedisCache;

/**
 * Checks that ShedLock is wired into the running application: locks are kept in the shedlock
 * table, every scheduled bean is wrapped by the ShedLock proxy, and two concurrent invocations of
 * a protected job run its body only once - as happens when two instances of the server fire the
 * same job. See also {@code ScheduledJobLockTest}, which checks the @SchedulerLock annotations,
 * and {@code ShedLockSchedulerIntegrationTest}, which checks that a locked job does not run.
 * <p>
 * Uses a private database because the expiry scheduler can update existing fixture rows
 * and commits outside the test transaction.
 * </p>
 */
@SpringBootTest
@FreshDatabase
class ScheduledJobLockIntegrationTest extends BaseDBIntegrationTest {

    private static final String LOCK_NAME = "ServiceResource_Expire";

    private static final long TIMEOUT_SECONDS = 30;

    @MockitoBean
    private CandidateRedisCache candidateRedisCache;

    @Autowired private ApplicationContext applicationContext;
    @Autowired private LockProvider lockProvider;
    @Autowired private ResourceExpiryScheduler resourceExpiryScheduler;
    @Autowired private ServiceResourceRepository serviceResourceRepository;
    @Autowired private DataSource dataSource;
    @Autowired private JdbcTemplate jdbc;

    private Long resourceId;

    @BeforeEach
    void setUp() {
        releaseLock();
    }

    @AfterEach
    void tearDown() {
        releaseLock();
        if (resourceId != null) {
            serviceResourceRepository.deleteById(resourceId);
        }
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
        resourceId = expiredResource().getId();

        ExecutorService executor = Executors.newFixedThreadPool(2);
        try (Connection blocker = dataSource.getConnection()) {
            //Row-lock the resource so that the job body blocks when it tries to expire it
            blocker.setAutoCommit(false);
            try (PreparedStatement select = blocker.prepareStatement(
                "select id from service_resource where id = ? for update")) {
                select.setLong(1, resourceId);
                select.executeQuery();
            }

            //First invocation takes the ShedLock lock, then blocks inside the job body
            Future<?> first = executor.submit(resourceExpiryScheduler::markResourcesAsExpired);
            awaitLockTaken();

            //Second invocation, while the first still holds the lock, should skip the body.
            //If it ran the body it would block on the row lock too, and time out here.
            Future<?> second = executor.submit(resourceExpiryScheduler::markResourcesAsExpired);
            second.get(TIMEOUT_SECONDS, TimeUnit.SECONDS);
            assertThat(first.isDone()).as("first invocation still running").isFalse();

            blocker.rollback();
            first.get(TIMEOUT_SECONDS, TimeUnit.SECONDS);
        } finally {
            executor.shutdownNow();
        }

        assertThat(status(resourceId)).isEqualTo(ResourceStatus.EXPIRED);

        //lockAtLeastFor (23 hours) keeps the lock after the job has finished
        assertThat(jdbc.queryForObject(
            "select lock_until > now() at time zone 'utc' + interval '22 hours' from shedlock"
                + " where name = ?", Boolean.class, LOCK_NAME)).isTrue();
    }

    private void awaitLockTaken() throws InterruptedException {
        long deadline = System.currentTimeMillis() + TimeUnit.SECONDS.toMillis(TIMEOUT_SECONDS);
        while (System.currentTimeMillis() < deadline) {
            Boolean locked = jdbc.query(
                "select lock_until > now() at time zone 'utc' from shedlock where name = ?",
                rs -> rs.next() ? rs.getBoolean(1) : false, LOCK_NAME);
            if (Boolean.TRUE.equals(locked)) {
                return;
            }
            Thread.sleep(50);
        }
        throw new AssertionError("first invocation did not take the ShedLock lock");
    }

    private ServiceResourceEntity expiredResource() {
        ServiceResourceEntity resource = new ServiceResourceEntity();
        resource.setProvider(ServiceProvider.DUOLINGO);
        resource.setServiceCode(ServiceCode.TEST_PROCTORED);
        resource.setResourceCode("TC1602-" + UUID.randomUUID());
        resource.setStatus(ResourceStatus.AVAILABLE);
        resource.setExpiresAt(OffsetDateTime.now().minusDays(1));
        resource.setResourceType(ResourceType.UNIQUE);
        return serviceResourceRepository.saveAndFlush(resource);
    }

    private ResourceStatus status(Long id) {
        return serviceResourceRepository.findById(id).orElseThrow().getStatus();
    }

    /** Releases the lock as ShedLock does, keeping the row (which ShedLock remembers exists). */
    private void releaseLock() {
        jdbc.update("update shedlock set lock_until = '2000-01-01' where name = ?", LOCK_NAME);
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
