-- Browser calling through Plivo (Phase 2b).

ALTER TABLE calls
  ADD COLUMN call_ref       CHAR(32)     NULL UNIQUE AFTER provider_call_id,  -- secret one-time code: links Plivo's requests to this row
  ADD COLUMN hangup_cause   VARCHAR(100) NULL AFTER duration_seconds;

-- People who asked not to be called. The server refuses to dial them.
ALTER TABLE contacts
  ADD COLUMN do_not_call TINYINT(1) NOT NULL DEFAULT 0 AFTER is_primary;

-- Small values the app has to remember (e.g. the id of our application inside Plivo).
CREATE TABLE IF NOT EXISTS app_settings (
  name       VARCHAR(100) PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
