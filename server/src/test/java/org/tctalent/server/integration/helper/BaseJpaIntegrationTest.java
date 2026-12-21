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

package org.tctalent.server.integration.helper;

import java.util.Optional;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.AuditorAware;
import org.tctalent.server.configuration.JpaAuditingConfig;
import org.tctalent.server.model.db.User;

/**
 * Base class for JPA/repository integration tests.
 * Extends BaseDBIntegrationTest to reuse the PostgreSQL Testcontainer setup.
 * <p>
 * JPA auditing is enabled as in the application ({@link JpaAuditingConfig}), with no current
 * auditor. Without it, the entities' {@code AuditingEntityListener} would be configured from
 * whichever other cached Spring test context last registered the auditing aspect, and would fail
 * once that context is closed - depending on the order in which test classes run.
 * </p>
 */
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import({JpaAuditingConfig.class, BaseJpaIntegrationTest.NoAuditorConfig.class})
public abstract class BaseJpaIntegrationTest extends BaseDBIntegrationTest {

    /**
     * Replaces the application's auditor provider, which needs the service layer.
     */
    @TestConfiguration(proxyBeanMethods = false)
    static class NoAuditorConfig {

        @Bean
        AuditorAware<User> auditorProvider() {
            return Optional::empty;
        }
    }
}
