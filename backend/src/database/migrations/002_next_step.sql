-- What the next follow-up actually is ("Demo meeting at 15:00", "Send proposal", "Call again"),
-- so My Day shows WHAT to do, not only WHEN.
ALTER TABLE activities ADD COLUMN next_step VARCHAR(255) NULL AFTER next_follow_up_at;
ALTER TABLE accounts   ADD COLUMN next_step VARCHAR(255) NULL AFTER next_follow_up_at;
ALTER TABLE deals      ADD COLUMN next_step VARCHAR(255) NULL AFTER next_follow_up_at;
