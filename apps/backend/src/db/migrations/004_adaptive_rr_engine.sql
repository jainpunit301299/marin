-- PTRM Phase 3 (Adaptive Risk-Reward Engine) Additive Migration
-- Preserves all existing trading plans, orders, positions, and journal entries.

CREATE TABLE IF NOT EXISTS adaptive_risk_settings (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  risk_mode ENUM('CONSERVATIVE', 'BALANCED', 'AGGRESSIVE', 'CUSTOM') NOT NULL DEFAULT 'BALANCED',
  min_reliable_sample_size INT NOT NULL DEFAULT 20,
  min_required_rr_default DECIMAL(6, 2) NOT NULL DEFAULT 1.50,
  custom_risk_multiplier DECIMAL(6, 3) NOT NULL DEFAULT 1.000,
  reduce_size_drawdown_pct DECIMAL(6, 2) NOT NULL DEFAULT 50.00,
  scaling_rules_json JSON NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_adaptive_settings_user (user_id),
  CONSTRAINT fk_adaptive_settings_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS adaptive_recommendations (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  trading_plan_id CHAR(36) NULL,
  paper_order_id CHAR(36) NULL,
  algorithm_version VARCHAR(40) NOT NULL,
  risk_mode ENUM('CONSERVATIVE', 'BALANCED', 'AGGRESSIVE', 'CUSTOM') NOT NULL,
  decision ENUM('ACCEPT', 'REDUCE_POSITION_SIZE', 'WAIT_MODIFY_SETUP', 'REJECT') NOT NULL,
  inputs_json JSON NOT NULL,
  outputs_json JSON NOT NULL,
  reasons_json JSON NOT NULL,
  user_accepted_suggestion TINYINT(1) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_adaptive_rec_user_created (user_id, created_at),
  KEY idx_adaptive_rec_order (paper_order_id),
  CONSTRAINT fk_adaptive_rec_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE paper_orders
  ADD COLUMN adaptive_recommendation_id CHAR(36) NULL AFTER trading_plan_id;

CREATE INDEX idx_paper_orders_adaptive_rec ON paper_orders (adaptive_recommendation_id);
