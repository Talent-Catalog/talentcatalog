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

import java.util.List;
import java.util.Map;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.core.env.MapPropertySource;
import org.springframework.test.context.ContextConfigurationAttributes;
import org.springframework.test.context.ContextCustomizer;
import org.springframework.test.context.ContextCustomizerFactory;
import org.springframework.test.context.MergedContextConfiguration;

/** Supplies the database before Spring refreshes the context and initializes its datasource. */
public final class DatabaseContextCustomizerFactory implements ContextCustomizerFactory {

  @Override
  public ContextCustomizer createContextCustomizer(Class<?> testClass,
      List<ContextConfigurationAttributes> configAttributes) {
    // A record's equality is part of the Spring context cache key. Ordinary classes
    // can share contexts; each isolated class must have a different cache key.
    return new DatabaseContextCustomizer(
        AnnotatedElementUtils.hasAnnotation(testClass, FreshDatabase.class) ? testClass : null);
  }

  private record DatabaseContextCustomizer(Class<?> isolatedTestClass) implements ContextCustomizer {

    @Override
    public void customizeContext(ConfigurableApplicationContext context,
        MergedContextConfiguration mergedConfig) {
      String url = isolatedTestClass == null
          ? PostgresTestContainer.sharedJdbcUrl() : PostgresTestContainer.freshJdbcUrl();
      context.getEnvironment().getPropertySources().addFirst(new MapPropertySource(
          "tcIntegrationDatabase", Map.of(
              "spring.datasource.url", url,
              "spring.datasource.username", PostgresTestContainer.username(),
              "spring.datasource.password", PostgresTestContainer.password())));
    }
  }
}
