-- PTRM Phase 1 Initial Schema (MySQL 8.0+)
-- All monetary values use DECIMAL(18, 4). All timestamps are UTC DATETIME(3).

CREATE TABLE IF NOT EXISTS users (
  id CHAR(36) NOT NULL,
  email VARCHAR(255) NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('TRADER', 'ADMIN') NOT NULL DEFAULT 'TRADER',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  last_login_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_sessions (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  refresh_token_hash CHAR(64) NOT NULL,
  user_agent VARCHAR(512) NULL,
  ip_address VARCHAR(64) NULL,
  expires_at DATETIME(3) NOT NULL,
  revoked_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_sessions_user_id (user_id),
  KEY idx_sessions_token_hash (refresh_token_hash),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS trading_risk_profiles (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  profile_name VARCHAR(80) NOT NULL,
  trading_mode ENUM('PAPER', 'LIVE') NOT NULL DEFAULT 'PAPER',
  base_currency VARCHAR(10) NOT NULL DEFAULT 'INR',
  capital_allocated DECIMAL(18, 4) NULL,
  max_daily_loss_pct DECIMAL(6, 3) NULL,
  max_daily_loss_abs DECIMAL(18, 4) NULL,
  max_risk_per_trade_pct DECIMAL(6, 3) NULL,
  max_open_positions INT NULL,
  max_trades_per_day INT NULL,
  profit_lock_enabled TINYINT(1) NOT NULL DEFAULT 0,
  profit_lock_trigger_pct DECIMAL(6, 3) NULL,
  trailing_drawdown_pct DECIMAL(6, 3) NULL,
  custom_rules_json JSON NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_risk_profiles_user (user_id, is_active),
  CONSTRAINT fk_risk_profiles_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS broker_connections (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  broker_id VARCHAR(40) NOT NULL,
  display_name VARCHAR(80) NOT NULL,
  environment ENUM('PAPER', 'SANDBOX', 'LIVE') NOT NULL DEFAULT 'PAPER',
  encrypted_credentials TEXT NULL,
  credential_hint VARCHAR(32) NULL,
  account_config_json JSON NOT NULL,
  capabilities_json JSON NOT NULL,
  connection_status ENUM('DISCONNECTED', 'CONFIGURED', 'CONNECTED', 'ERROR') NOT NULL DEFAULT 'DISCONNECTED',
  is_enabled TINYINT(1) NOT NULL DEFAULT 0,
  last_verified_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_broker_connections_user (user_id, broker_id),
  CONSTRAINT fk_broker_connections_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ai_provider_configs (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  provider_id VARCHAR(40) NOT NULL,
  display_name VARCHAR(80) NOT NULL,
  model_id VARCHAR(120) NOT NULL,
  encrypted_api_key TEXT NULL,
  key_hint VARCHAR(32) NULL,
  settings_json JSON NOT NULL,
  is_default TINYINT(1) NOT NULL DEFAULT 0,
  is_enabled TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_ai_configs_user (user_id, provider_id),
  CONSTRAINT fk_ai_configs_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS trading_plans (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  risk_profile_id CHAR(36) NULL,
  plan_date DATE NOT NULL,
  title VARCHAR(160) NOT NULL,
  market_bias ENUM('BULLISH', 'BEARISH', 'NEUTRAL', 'VOLATILE') NOT NULL DEFAULT 'NEUTRAL',
  instruments_json JSON NOT NULL,
  rules_json JSON NOT NULL,
  notes TEXT NULL,
  status ENUM('DRAFT', 'ACTIVE', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_trading_plans_user_date (user_id, plan_date),
  CONSTRAINT fk_trading_plans_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_trading_plans_risk FOREIGN KEY (risk_profile_id) REFERENCES trading_risk_profiles (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS paper_orders (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  risk_profile_id CHAR(36) NULL,
  trading_plan_id CHAR(36) NULL,
  broker_connection_id CHAR(36) NULL,
  trading_mode ENUM('PAPER') NOT NULL DEFAULT 'PAPER',
  exchange VARCHAR(20) NOT NULL,
  symbol VARCHAR(64) NOT NULL,
  instrument_type ENUM('CE', 'PE', 'FUT', 'EQ') NOT NULL,
  strike_price DECIMAL(14, 2) NULL,
  expiry_date DATE NULL,
  side ENUM('BUY', 'SELL') NOT NULL,
  order_type ENUM('MARKET', 'LIMIT', 'SL', 'SL_M') NOT NULL,
  quantity INT NOT NULL,
  lot_size INT NOT NULL DEFAULT 1,
  limit_price DECIMAL(18, 4) NULL,
  stop_loss_price DECIMAL(18, 4) NULL,
  filled_price DECIMAL(18, 4) NULL,
  status ENUM('PENDING', 'FILLED', 'CANCELLED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
  rejection_reason VARCHAR(255) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_paper_orders_user (user_id, created_at),
  CONSTRAINT fk_paper_orders_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS paper_positions (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  exchange VARCHAR(20) NOT NULL,
  symbol VARCHAR(64) NOT NULL,
  instrument_type ENUM('CE', 'PE', 'FUT', 'EQ') NOT NULL,
  side ENUM('BUY', 'SELL') NOT NULL,
  quantity INT NOT NULL,
  average_price DECIMAL(18, 4) NOT NULL,
  realized_pnl DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
  is_open TINYINT(1) NOT NULL DEFAULT 1,
  opened_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  closed_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  KEY idx_paper_positions_user_open (user_id, is_open),
  CONSTRAINT fk_paper_positions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS journal_entries (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  paper_order_id CHAR(36) NULL,
  entry_date DATE NOT NULL,
  setup_tag VARCHAR(64) NULL,
  emotion_tag VARCHAR(64) NULL,
  notes TEXT NOT NULL,
  ai_feedback_json JSON NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_journal_user_date (user_id, entry_date),
  CONSTRAINT fk_journal_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id CHAR(36) NULL,
  actor_type ENUM('USER', 'SYSTEM', 'AI', 'BROKER') NOT NULL DEFAULT 'SYSTEM',
  action VARCHAR(100) NOT NULL,
  resource_type VARCHAR(64) NOT NULL,
  resource_id VARCHAR(64) NULL,
  severity ENUM('INFO', 'WARN', 'CRITICAL') NOT NULL DEFAULT 'INFO',
  metadata_json JSON NOT NULL,
  ip_address VARCHAR(64) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_audit_user_created (user_id, created_at),
  KEY idx_audit_action (action)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
