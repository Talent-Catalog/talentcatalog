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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.ContextCustomizer;

class DatabaseContextCustomizerFactoryTest {

  private final DatabaseContextCustomizerFactory factory = new DatabaseContextCustomizerFactory();

  @Test
  void ordinaryClassesCanShareSpringContexts() {
    assertEquals(key(SharedA.class), key(SharedB.class));
  }

  @Test
  void privateDatabasesHaveDistinctSpringContextCacheKeys() {
    assertEquals(key(IsolatedA.class), key(IsolatedA.class));
    assertNotEquals(key(SharedA.class), key(IsolatedA.class));
    assertNotEquals(key(IsolatedA.class), key(IsolatedB.class));
  }

  private ContextCustomizer key(Class<?> testClass) {
    return factory.createContextCustomizer(testClass, List.of());
  }

  static class SharedA { }

  static class SharedB { }

  @FreshDatabase
  static class IsolatedA { }

  @FreshDatabase
  static class IsolatedB { }
}
