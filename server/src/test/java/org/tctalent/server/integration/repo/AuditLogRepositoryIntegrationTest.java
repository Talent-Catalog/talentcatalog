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

package org.tctalent.server.integration.repo;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import jakarta.persistence.EntityManager;
import java.io.IOException;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.tctalent.server.integration.helper.BaseJpaIntegrationTest;
import org.tctalent.server.integration.helper.PostgresTestContainer;
import org.tctalent.server.model.db.AuditLog;
import org.tctalent.server.repository.db.AuditLogRepository;
import org.tctalent.server.service.db.audit.AuditAction;
import org.tctalent.server.service.db.audit.AuditType;

/**
 * Checks that audit log entries keep the time of the event, not just the date, now that
 * audit_log.event_date is a timestamptz (V2_36), against a database migrated from dump.sql -
 * TC-1593.
 */
class AuditLogRepositoryIntegrationTest extends BaseJpaIntegrationTest {

  // A time with a non-UTC offset and fractional seconds, so that losing any part of it shows up.
  private static final OffsetDateTime EVENT_DATE =
      OffsetDateTime.of(2026, 3, 5, 14, 37, 12, 123_456_000, ZoneOffset.ofHours(3));

  @Autowired private EntityManager entityManager;
  @Autowired private AuditLogRepository auditLogRepository;

  @BeforeAll
  public static void setup() throws IOException, InterruptedException {
    PostgresTestContainer.startContainer();
  }

  @Test
  @DisplayName("audit_log.event_date is a timestamp with time zone")
  void eventDateColumnIsTimestamptz() {
    String dataType = (String) entityManager.createNativeQuery(
            "SELECT data_type FROM information_schema.columns "
                + "WHERE table_name = 'audit_log' AND column_name = 'event_date'")
        .getSingleResult();

    assertEquals("timestamp with time zone", dataType);
  }

  @Test
  @DisplayName("an audit log entry is read back with the same date and time it was saved with")
  void auditLogKeepsEventTime() {
    AuditLog saved = auditLogRepository.save(createAuditLog("TC-1593-by-id"));
    flushAndClear();

    AuditLog found = auditLogRepository.findById(saved.getId()).orElseThrow();

    assertSameInstant(found);
    assertEquals(42L, found.getUserId());
    assertEquals(AuditType.CANDIDATE_OCCUPATION, found.getType());
    assertEquals(AuditAction.UPDATE, found.getAction());
    assertEquals("Audit log integration test", found.getDescription());
  }

  @Test
  @DisplayName("findByTypeAndObjectRef returns the entry with its date and time")
  void findByTypeAndObjectRefKeepsEventTime() {
    auditLogRepository.save(createAuditLog("TC-1593-by-ref"));
    flushAndClear();

    AuditLog found =
        auditLogRepository.findByTypeAndObjectRef(AuditType.CANDIDATE_OCCUPATION, "TC-1593-by-ref");

    assertNotNull(found);
    assertSameInstant(found);
  }

  private AuditLog createAuditLog(String objectRef) {
    return new AuditLog(EVENT_DATE, 42L, AuditType.CANDIDATE_OCCUPATION, AuditAction.UPDATE,
        objectRef, "Audit log integration test");
  }

  // Makes the next read come from the database rather than the persistence context.
  private void flushAndClear() {
    entityManager.flush();
    entityManager.clear();
  }

  // Hibernate reads timestamptz values back normalized to one offset, so compare the instants.
  private void assertSameInstant(AuditLog found) {
    assertNotNull(found.getEventDate());
    assertTrue(EVENT_DATE.isEqual(found.getEventDate()),
        "Expected " + EVENT_DATE + " but was " + found.getEventDate());
  }
}
