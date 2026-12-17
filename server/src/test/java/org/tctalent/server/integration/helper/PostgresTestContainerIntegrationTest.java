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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class PostgresTestContainerIntegrationTest {

  @Test
  void sharedDatabaseIsRestoredOnceAndFreshDatabasesAreIndependent() throws SQLException {
    String sharedUrl = PostgresTestContainer.sharedJdbcUrl();
    String probe = "tc_restore_probe_" + UUID.randomUUID().toString().replace("-", "");
    try (Connection shared = connect(sharedUrl)) {
      execute(shared, "CREATE TABLE " + probe + " (id integer)");
      try {
        assertEquals(sharedUrl, PostgresTestContainer.sharedJdbcUrl());
        // A second initialization must neither restore the dump nor replace the database.
        assertTrue(tableExists(shared, probe));
        assertEquals(1, PostgresTestContainer.dumpRestoreCount());

        String freshA = PostgresTestContainer.freshJdbcUrl();
        String freshB = PostgresTestContainer.freshJdbcUrl();
        assertNotEquals(sharedUrl, freshA);
        assertNotEquals(freshA, freshB);
        try (Connection a = connect(freshA); Connection b = connect(freshB)) {
          assertTrue(tableExists(a, "users"), "First clone must contain restored fixture schema");
          assertTrue(tableExists(b, "users"), "Second clone must contain restored fixture schema");
          assertFalse(tableExists(a, probe));
          assertFalse(tableExists(b, probe));
          execute(a, "CREATE TABLE " + probe + " (id integer)");
          execute(a, "INSERT INTO " + probe + " VALUES (1)");
          assertFalse(tableExists(b, probe));
          try (Statement statement = shared.createStatement();
              ResultSet rows = statement.executeQuery("SELECT count(*) FROM " + probe)) {
            assertTrue(rows.next());
            assertEquals(0, rows.getInt(1));
          }
        }
        assertEquals(1, PostgresTestContainer.dumpRestoreCount());
      } finally {
        execute(shared, "DROP TABLE IF EXISTS " + probe);
      }
    }
  }

  private static Connection connect(String url) throws SQLException {
    return DriverManager.getConnection(url, PostgresTestContainer.username(),
        PostgresTestContainer.password());
  }

  private static void execute(Connection connection, String sql) throws SQLException {
    try (Statement statement = connection.createStatement()) {
      statement.execute(sql);
    }
  }

  private static boolean tableExists(Connection connection, String table) throws SQLException {
    try (ResultSet tables = connection.getMetaData().getTables(null, "public", table,
        new String[]{"TABLE"})) {
      return tables.next();
    }
  }
}
