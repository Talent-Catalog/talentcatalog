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

import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.ContextCustomizerFactories;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * Base for PostgreSQL integration tests. The Spring context receives its datasource
 * before refresh. Tests share the database unless explicitly annotated with
 * {@link FreshDatabase}; rollback or explicit cleanup is required for shared tests.
 */
@Testcontainers
@ActiveProfiles("test")
@ContextCustomizerFactories(DatabaseContextCustomizerFactory.class)
public abstract class BaseDBIntegrationTest {

  public boolean isContainerInitialised() {
    return PostgresTestContainer.isRunning();
  }
}
