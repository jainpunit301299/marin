-- PTRM Phase 3 Migration: Advanced Analytics, Trading DNA & AI Coach
-- Strictly additive; preserves all existing user trades, plans, and journal entries.

ALTER TABLE journal_entries
  ADD COLUMN paper_position_id CHAR(36) NULL AFTER paper_order_id,
  ADD COLUMN setup_id CHAR(36) NULL AFTER paper_position_id,
  ADD COLUMN market_context VARCHAR(500) NULL AFTER pnl_snapshot,
  ADD COLUMN user_reasoning TEXT NULL AFTER market_context,
  ADD COLUMN planned_entry DECIMAL(18, 4) NULL AFTER user_reasoning,
  ADD COLUMN planned_sl DECIMAL(18, 4) NULL AFTER planned_entry,
  ADD COLUMN planned_target DECIMAL(18, 4) NULL AFTER planned_sl,
  ADD COLUMN what_went_right TEXT NULL AFTER planned_target,
  ADD COLUMN what_went_wrong TEXT NULL AFTER what_went_right,
  ADD COLUMN lessons_learned TEXT NULL AFTER what_went_wrong,
  ADD COLUMN linked_rule_ids_json JSON NULL AFTER lessons_learned,
  ADD COLUMN linked_hypothesis_ids_json JSON NULL AFTER linked_rule_ids_json,
  ADD COLUMN behavior_tags_json JSON NULL AFTER linked_hypothesis_ids_json;

CREATE TABLE IF NOT EXISTS trade_screenshots (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  journal_entry_id CHAR(36) NULL,
  paper_position_id CHAR(36) NULL,
  category ENUM('BEFORE_ENTRY', 'ENTRY', 'DURING_TRADE', 'EXIT', 'POST_TRADE') NOT NULL,
  mime_type VARCHAR(64) NOT NULL,
  image_data_url MEDIUMTEXT NOT NULL,
  caption VARCHAR(255) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_screenshots_user_pos (user_id, paper_position_id),
  KEY idx_screenshots_journal (journal_entry_id),
  CONSTRAINT fk_screenshots_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS trading_rules (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  rule_group_id CHAR(36) NOT NULL,
  title VARCHAR(160) NOT NULL,
  description TEXT NOT NULL,
  category ENUM('ENTRY', 'EXIT', 'RISK', 'SETUP', 'MARKET_CONDITION', 'BEHAVIOURAL', 'COUNTER_DIRECTIONAL', 'PROFIT_PROTECTION') NOT NULL,
  conditions_json JSON NOT NULL,
  setup_id CHAR(36) NULL,
  strategy_type VARCHAR(40) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  approval_status ENUM('DRAFT', 'APPROVED', 'REJECTED', 'DEPRECATED') NOT NULL DEFAULT 'DRAFT',
  version INT NOT NULL DEFAULT 1,
  approved_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_rules_user_status (user_id, approval_status, is_active),
  KEY idx_rules_group (user_id, rule_group_id),
  CONSTRAINT fk_rules_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS trading_setups (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  name VARCHAR(120) NOT NULL,
  description TEXT NOT NULL,
  direction ENUM('BULLISH', 'BEARISH', 'NEUTRAL', 'VOLATILE') NOT NULL DEFAULT 'NEUTRAL',
  entry_conditions TEXT NULL,
  confirmation_conditions TEXT NULL,
  invalidations TEXT NULL,
  stop_loss_methodology VARCHAR(255) NULL,
  target_methodology VARCHAR(255) NULL,
  preferred_market_conditions VARCHAR(255) NULL,
  avoid_conditions VARCHAR(255) NULL,
  associated_strategies_json JSON NOT NULL,
  associated_rule_ids_json JSON NOT NULL,
  reference_images_json JSON NOT NULL,
  notes TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_setups_user (user_id, name),
  CONSTRAINT fk_setups_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS dna_learning_items (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  learning_category ENUM('STATISTICAL_OBSERVATION', 'UNVERIFIED_HYPOTHESIS', 'COMMON_MISTAKE', 'SUCCESSFUL_PATTERN', 'EXPERIMENT') NOT NULL,
  title VARCHAR(160) NOT NULL,
  description TEXT NOT NULL,
  source_type ENUM('USER', 'SYSTEM_INFERRED', 'AI_SUGGESTED') NOT NULL DEFAULT 'USER',
  status ENUM('ACTIVE', 'TESTING', 'PROMOTED_TO_RULE', 'ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
  supporting_trade_ids_json JSON NOT NULL,
  metrics_json JSON NOT NULL,
  sample_size INT NOT NULL DEFAULT 0,
  confidence_label VARCHAR(40) NULL,
  user_corrected TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_dna_learning_user (user_id, learning_category, status),
  CONSTRAINT fk_dna_learning_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ai_feedback_history (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  provider_id VARCHAR(40) NOT NULL,
  model_id VARCHAR(120) NOT NULL,
  analysis_type ENUM('TRADE_COACH', 'DAILY_REVIEW', 'WEEKLY_REVIEW', 'BEHAVIOURAL_ANALYSIS', 'PATTERN_DISCOVERY', 'JOURNAL_REVIEW') NOT NULL,
  target_ref_id VARCHAR(64) NULL,
  review_period VARCHAR(64) NULL,
  input_snapshot_json JSON NOT NULL,
  feedback_text LONGTEXT NOT NULL,
  structured_recommendations_json JSON NOT NULL,
  user_response TEXT NULL,
  decision_status ENUM('PENDING', 'ACCEPTED', 'REJECTED', 'MODIFIED') NOT NULL DEFAULT 'PENDING',
  linked_rule_ids_json JSON NOT NULL,
  linked_learning_ids_json JSON NOT NULL,
  version INT NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_ai_feedback_user (user_id, analysis_type, created_at),
  CONSTRAINT fk_ai_feedback_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ai_discovered_patterns (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  feedback_id CHAR(36) NULL,
  title VARCHAR(160) NOT NULL,
  description TEXT NOT NULL,
  supporting_trade_ids_json JSON NOT NULL,
  sample_size INT NOT NULL DEFAULT 0,
  metrics_json JSON NOT NULL,
  confidence_notes VARCHAR(500) NULL,
  status ENUM('UNVERIFIED', 'TESTING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'UNVERIFIED',
  user_notes TEXT NULL,
  related_experiment_id CHAR(36) NULL,
  discovered_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_ai_patterns_user (user_id, status),
  CONSTRAINT fk_ai_patterns_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_paper_positions_analytics ON paper_positions (user_id, is_open, closed_at);
CREATE INDEX idx_paper_orders_analytics ON paper_orders (user_id, status, created_at);
CREATE INDEX idx_journal_position ON journal_entries (user_id, paper_position_id);
