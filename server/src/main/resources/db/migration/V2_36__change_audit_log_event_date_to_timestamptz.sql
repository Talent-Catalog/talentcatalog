-- AuditLog.eventDate is an OffsetDateTime, but audit_log.event_date was created as a date, so the
-- time and offset of each audit event were dropped. Existing rows only have a date, so they become
-- midnight UTC on that date (TC-1593).
ALTER TABLE audit_log
    ALTER COLUMN event_date TYPE timestamp with time zone
        USING event_date::timestamp AT TIME ZONE 'UTC';
