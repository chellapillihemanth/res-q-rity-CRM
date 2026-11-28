-- Phase 2a: activity logging (calls, meetings, emails, notes) and telephony-ready call records.

-- Every interaction with an account. "What was discussed" is mandatory.
CREATE TABLE IF NOT EXISTS activities (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  account_id        INT UNSIGNED NOT NULL,
  deal_id           INT UNSIGNED NULL,
  contact_id        INT UNSIGNED NULL,
  user_id           INT UNSIGNED NOT NULL,             -- who did it
  type              ENUM('call','meeting','email','whatsapp','note') NOT NULL,
  direction         ENUM('outbound','inbound') NULL,
  outcome           ENUM('interested','callback','meeting_scheduled','not_interested',
                         'no_answer','busy','wrong_number','left_message','other') NULL,
  notes             TEXT NOT NULL,
  occurred_at       DATETIME NOT NULL,
  duration_seconds  INT UNSIGNED NULL,
  next_follow_up_at DATE NULL,                         -- the follow-up date set when this was logged
  source            ENUM('manual','telephony') NOT NULL DEFAULT 'manual',
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at        DATETIME NULL,
  INDEX idx_activities_account (account_id, occurred_at),
  INDEX idx_activities_user (user_id, occurred_at),
  INDEX idx_activities_deal (deal_id),
  CONSTRAINT fk_activities_account FOREIGN KEY (account_id) REFERENCES accounts(id),
  CONSTRAINT fk_activities_deal FOREIGN KEY (deal_id) REFERENCES deals(id),
  CONSTRAINT fk_activities_contact FOREIGN KEY (contact_id) REFERENCES contacts(id),
  CONSTRAINT fk_activities_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Phone calls placed through a telephony provider (Plivo, Phase 2b).
-- Filled by provider webhooks; AI columns are filled in Phase 3.
CREATE TABLE IF NOT EXISTS calls (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  activity_id       INT UNSIGNED NULL,                 -- the activity created when the call ends
  account_id        INT UNSIGNED NOT NULL,
  contact_id        INT UNSIGNED NULL,
  deal_id           INT UNSIGNED NULL,
  user_id           INT UNSIGNED NOT NULL,
  provider          VARCHAR(30) NOT NULL,              -- 'plivo'
  provider_call_id  VARCHAR(100) NULL UNIQUE,
  direction         ENUM('outbound','inbound') NOT NULL DEFAULT 'outbound',
  from_number       VARCHAR(40) NULL,
  to_number         VARCHAR(40) NULL,
  status            VARCHAR(30) NOT NULL DEFAULT 'initiated',  -- initiated/ringing/in_progress/completed/no_answer/busy/failed
  started_at        DATETIME NULL,
  answered_at       DATETIME NULL,
  ended_at          DATETIME NULL,
  duration_seconds  INT UNSIGNED NULL,
  recording_url     VARCHAR(500) NULL,                 -- provider URL (expires)
  recording_path    VARCHAR(500) NULL,                 -- our own stored copy
  transcript        MEDIUMTEXT NULL,
  ai_summary        JSON NULL,
  ai_status         ENUM('none','pending','processing','done','failed') NOT NULL DEFAULT 'none',
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_calls_account (account_id),
  INDEX idx_calls_user (user_id, created_at),
  CONSTRAINT fk_calls_account FOREIGN KEY (account_id) REFERENCES accounts(id),
  CONSTRAINT fk_calls_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_calls_activity FOREIGN KEY (activity_id) REFERENCES activities(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Account-level contact tracking (for prospects/leads that have no deal yet).
ALTER TABLE accounts
  ADD COLUMN first_contacted_at DATETIME NULL AFTER became_lead_at,
  ADD COLUMN last_activity_at   DATETIME NULL AFTER first_contacted_at,
  ADD COLUMN next_follow_up_at  DATE NULL AFTER last_activity_at,
  ADD INDEX idx_accounts_followup (next_follow_up_at);
