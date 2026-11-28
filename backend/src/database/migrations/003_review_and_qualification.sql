-- Prospect status tracking, "not interested" kept with reason/who/when,
-- lead qualification fields, and admin review of calls.

ALTER TABLE accounts
  ADD COLUMN last_call_outcome        VARCHAR(30)  NULL AFTER next_step,
  ADD COLUMN disqualified_reason      VARCHAR(255) NULL AFTER last_call_outcome,
  ADD COLUMN disqualified_by          INT UNSIGNED NULL AFTER disqualified_reason,
  ADD COLUMN disqualified_at          DATETIME     NULL AFTER disqualified_by,
  -- Qualification (filled during calls). Score = how many of the 6 are known.
  ADD COLUMN qual_need                VARCHAR(255) NULL,   -- what they're interested in
  ADD COLUMN qual_current_tools       VARCHAR(255) NULL,   -- what they use today
  ADD COLUMN qual_users               INT UNSIGNED NULL,   -- employees / users to cover
  ADD COLUMN qual_decision_maker      ENUM('yes','no') NULL,
  ADD COLUMN qual_decision_maker_name VARCHAR(150) NULL,
  ADD COLUMN qual_budget              VARCHAR(100) NULL,
  ADD COLUMN qual_timeline            VARCHAR(50)  NULL,
  ADD COLUMN qual_score               TINYINT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN qual_updated_at          DATETIME NULL;

ALTER TABLE activities
  ADD COLUMN review_status  ENUM('good','needs_coaching') NULL,
  ADD COLUMN review_comment TEXT NULL,
  ADD COLUMN reviewed_by    INT UNSIGNED NULL,
  ADD COLUMN reviewed_at    DATETIME NULL,
  ADD INDEX idx_activities_type (type, occurred_at);

-- Backfill from existing data
UPDATE accounts a
SET last_call_outcome = (
  SELECT ac.outcome FROM activities ac
  WHERE ac.account_id = a.id AND ac.type = 'call' AND ac.deleted_at IS NULL
  ORDER BY ac.occurred_at DESC, ac.id DESC LIMIT 1
);

UPDATE accounts a
SET disqualified_at = (SELECT MAX(h.changed_at) FROM account_stage_history h
                       WHERE h.account_id = a.id AND h.to_stage = 'disqualified'),
    disqualified_by = (SELECT h.changed_by FROM account_stage_history h
                       WHERE h.account_id = a.id AND h.to_stage = 'disqualified'
                       ORDER BY h.id DESC LIMIT 1)
WHERE a.lifecycle_stage = 'disqualified';
