-- Res-Q-Rity CRM schema (MySQL 8+)
-- Money is stored as whole rupees in BIGINT columns ending in _inr (no float rounding errors).
-- Rows are never hard-deleted: deleted_at marks a soft delete, audit_log keeps every change.

CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(120) NOT NULL,
  email         VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role          ENUM('admin','sales') NOT NULL DEFAULT 'sales',
  is_active     TINYINT(1) NOT NULL DEFAULT 1,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Login sessions: gives us clock-in / clock-out / time on platform.
CREATE TABLE IF NOT EXISTS user_sessions (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id      INT UNSIGNED NOT NULL,
  login_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  logout_at    DATETIME NULL,
  ip           VARCHAR(64) NULL,
  user_agent   VARCHAR(255) NULL,
  INDEX idx_sessions_user (user_id, login_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Companies. A prospect and a lead are the same company in different lifecycle stages.
CREATE TABLE IF NOT EXISTS accounts (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name            VARCHAR(200) NOT NULL,
  domain          VARCHAR(190) NULL,
  website         VARCHAR(255) NULL,
  industry        VARCHAR(120) NULL,
  employee_count  INT UNSIGNED NULL,
  city            VARCHAR(120) NULL,
  linkedin_url    VARCHAR(255) NULL,
  source          ENUM('apollo','referral','manual','other') NOT NULL DEFAULT 'manual',
  apollo_id       VARCHAR(64) NULL UNIQUE,
  lifecycle_stage ENUM('prospect','lead','customer','churned','disqualified') NOT NULL DEFAULT 'prospect',
  became_lead_at  DATETIME NULL,          -- first time it reached lead (or beyond); drives conversion ratio
  owner_id        INT UNSIGNED NULL,
  notes           TEXT NULL,
  created_by      INT UNSIGNED NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at      DATETIME NULL,
  INDEX idx_accounts_stage (lifecycle_stage),
  INDEX idx_accounts_owner (owner_id),
  INDEX idx_accounts_domain (domain),
  INDEX idx_accounts_created (created_at),
  CONSTRAINT fk_accounts_owner FOREIGN KEY (owner_id) REFERENCES users(id),
  CONSTRAINT fk_accounts_creator FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS account_stage_history (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  account_id  INT UNSIGNED NOT NULL,
  from_stage  VARCHAR(20) NULL,
  to_stage    VARCHAR(20) NOT NULL,
  changed_by  INT UNSIGNED NULL,
  changed_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_ash_account (account_id),
  CONSTRAINT fk_ash_account FOREIGN KEY (account_id) REFERENCES accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Who owned what, and when it was handed over (salesperson transitions).
CREATE TABLE IF NOT EXISTS ownership_history (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  entity_type   ENUM('account','deal') NOT NULL,
  entity_id     INT UNSIGNED NOT NULL,
  from_user_id  INT UNSIGNED NULL,
  to_user_id    INT UNSIGNED NULL,
  reason        VARCHAR(255) NULL,
  changed_by    INT UNSIGNED NULL,
  changed_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_oh_entity (entity_type, entity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Client-side points of contact.
CREATE TABLE IF NOT EXISTS contacts (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  account_id  INT UNSIGNED NOT NULL,
  name        VARCHAR(150) NOT NULL,
  title       VARCHAR(150) NULL,
  email       VARCHAR(190) NULL,
  phone       VARCHAR(40) NULL,
  linkedin_url VARCHAR(255) NULL,
  is_primary  TINYINT(1) NOT NULL DEFAULT 0,
  apollo_id   VARCHAR(64) NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at  DATETIME NULL,
  INDEX idx_contacts_account (account_id),
  INDEX idx_contacts_email (email),
  CONSTRAINT fk_contacts_account FOREIGN KEY (account_id) REFERENCES accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Vendors whose tools we resell (KnowBe4, CrowdStrike, ...).
CREATE TABLE IF NOT EXISTS oems (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(150) NOT NULL UNIQUE,
  website     VARCHAR(255) NULL,
  notes       TEXT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at  DATETIME NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS oem_contacts (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  oem_id      INT UNSIGNED NOT NULL,
  name        VARCHAR(150) NOT NULL,
  title       VARCHAR(150) NULL,
  email       VARCHAR(190) NULL,
  phone       VARCHAR(40) NULL,
  region      VARCHAR(100) NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at  DATETIME NULL,
  INDEX idx_oem_contacts_oem (oem_id),
  CONSTRAINT fk_oem_contacts_oem FOREIGN KEY (oem_id) REFERENCES oems(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS products (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  oem_id      INT UNSIGNED NOT NULL,
  name        VARCHAR(150) NOT NULL,
  category    VARCHAR(100) NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at  DATETIME NULL,
  UNIQUE KEY uq_products_oem_name (oem_id, name),
  CONSTRAINT fk_products_oem FOREIGN KEY (oem_id) REFERENCES oems(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Sales opportunities. One account can have many deals (new, renewal, upsell).
CREATE TABLE IF NOT EXISTS deals (
  id                     INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  account_id             INT UNSIGNED NOT NULL,
  product_id             INT UNSIGNED NULL,
  owner_id               INT UNSIGNED NULL,
  title                  VARCHAR(200) NOT NULL,
  deal_type              ENUM('new','renewal','upsell') NOT NULL DEFAULT 'new',
  stage                  ENUM('first_call','lead_qualified','negotiation','key_negotiation','won','lost') NOT NULL DEFAULT 'first_call',
  expected_min_inr       BIGINT UNSIGNED NULL,
  expected_max_inr       BIGINT UNSIGNED NULL,
  final_value_inr        BIGINT UNSIGNED NULL,
  expected_close_date    DATE NULL,
  next_follow_up_at      DATE NULL,
  first_call_at          DATE NULL,
  won_at                 DATETIME NULL,
  lost_at                DATETIME NULL,
  lost_reason            VARCHAR(255) NULL,
  parent_subscription_id INT UNSIGNED NULL,  -- set for renewal deals
  notes                  TEXT NULL,
  created_by             INT UNSIGNED NULL,
  created_at             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at             DATETIME NULL,
  INDEX idx_deals_account (account_id),
  INDEX idx_deals_owner_stage (owner_id, stage),
  INDEX idx_deals_won (stage, won_at),
  INDEX idx_deals_followup (next_follow_up_at),
  CONSTRAINT fk_deals_account FOREIGN KEY (account_id) REFERENCES accounts(id),
  CONSTRAINT fk_deals_product FOREIGN KEY (product_id) REFERENCES products(id),
  CONSTRAINT fk_deals_owner FOREIGN KEY (owner_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS deal_stage_history (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  deal_id     INT UNSIGNED NOT NULL,
  from_stage  VARCHAR(20) NULL,
  to_stage    VARCHAR(20) NOT NULL,
  changed_by  INT UNSIGNED NULL,
  changed_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_dsh_deal (deal_id),
  CONSTRAINT fk_dsh_deal FOREIGN KEY (deal_id) REFERENCES deals(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- A tool sold to a client (the "project"). Holds renewal dates and both POCs.
CREATE TABLE IF NOT EXISTS subscriptions (
  id                  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  account_id          INT UNSIGNED NOT NULL,
  product_id          INT UNSIGNED NOT NULL,
  deal_id             INT UNSIGNED NULL,
  start_date          DATE NOT NULL,
  term_months         SMALLINT UNSIGNED NOT NULL DEFAULT 12,
  first_renewal_date  DATE NOT NULL,
  next_renewal_date   DATE NOT NULL,
  value_inr           BIGINT UNSIGNED NULL,
  licenses            INT UNSIGNED NULL,
  status              ENUM('active','expired','cancelled') NOT NULL DEFAULT 'active',
  client_contact_id   INT UNSIGNED NULL,
  oem_contact_id      INT UNSIGNED NULL,
  notes               TEXT NULL,
  created_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at          DATETIME NULL,
  INDEX idx_subs_account (account_id),
  INDEX idx_subs_renewal (status, next_renewal_date),
  CONSTRAINT fk_subs_account FOREIGN KEY (account_id) REFERENCES accounts(id),
  CONSTRAINT fk_subs_product FOREIGN KEY (product_id) REFERENCES products(id),
  CONSTRAINT fk_subs_deal FOREIGN KEY (deal_id) REFERENCES deals(id),
  CONSTRAINT fk_subs_client_contact FOREIGN KEY (client_contact_id) REFERENCES contacts(id),
  CONSTRAINT fk_subs_oem_contact FOREIGN KEY (oem_contact_id) REFERENCES oem_contacts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- One row per email/automation ever sent. The UNIQUE key makes jobs safe to re-run.
CREATE TABLE IF NOT EXISTS notification_log (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  notif_key   VARCHAR(190) NOT NULL UNIQUE,
  type        VARCHAR(50) NOT NULL,
  sent_to     VARCHAR(500) NULL,
  payload     JSON NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Every create / update / delete: who did it, and what changed.
CREATE TABLE IF NOT EXISTS audit_log (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_id    INT UNSIGNED NULL,
  entity      VARCHAR(40) NOT NULL,
  entity_id   INT UNSIGNED NOT NULL,
  action      VARCHAR(40) NOT NULL,
  before_data JSON NULL,
  after_data  JSON NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_entity (entity, entity_id),
  INDEX idx_audit_actor (actor_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
