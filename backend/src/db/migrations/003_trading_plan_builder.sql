-- PTRM Phase 3 Migration: Trading Plan Builder & Full Risk Engine Integration

ALTER TABLE trading_plans
  ADD COLUMN plan_type ENUM('DAILY', 'TEMPLATE', 'SWING') NOT NULL DEFAULT 'DAILY' AFTER title,
  ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 0 AFTER status,
  ADD COLUMN version INT NOT NULL DEFAULT 1 AFTER is_active,
  ADD COLUMN config_json JSON NULL AFTER rules_json;

ALTER TABLE daily_risk_snapshots
  ADD COLUMN counter_trades_count INT NOT NULL DEFAULT 0 AFTER trades_count,
  ADD COLUMN consecutive_losses INT NOT NULL DEFAULT 0 AFTER counter_trades_count,
  ADD COLUMN last_loss_at DATETIME(3) NULL AFTER consecutive_losses,
  ADD COLUMN cooldown_until DATETIME(3) NULL AFTER last_loss_at,
  ADD COLUMN primary_risk_consumed DECIMAL(18, 4) NOT NULL DEFAULT 0.0000 AFTER cooldown_until,
  ADD COLUMN counter_risk_consumed DECIMAL(18, 4) NOT NULL DEFAULT 0.0000 AFTER primary_risk_consumed,
  ADD COLUMN experimental_risk_consumed DECIMAL(18, 4) NOT NULL DEFAULT 0.0000 AFTER counter_risk_consumed,
  ADD COLUMN stepwise_locked_floor DECIMAL(18, 4) NULL AFTER experimental_risk_consumed;

ALTER TABLE paper_orders
  ADD COLUMN trade_classification ENUM('PRIMARY_SETUP', 'COUNTER_DIRECTIONAL', 'EXPERIMENTAL') NOT NULL DEFAULT 'PRIMARY_SETUP' AFTER trading_mode,
  ADD COLUMN strategy_type ENUM('OPTIONS_BUYING', 'BULL_CALL_SPREAD', 'BEAR_CALL_SPREAD', 'BULL_PUT_SPREAD', 'BEAR_PUT_SPREAD', 'FUTURES', 'EQUITY') NOT NULL DEFAULT 'OPTIONS_BUYING' AFTER trade_classification,
  ADD COLUMN estimated_risk_amount DECIMAL(18, 4) NOT NULL DEFAULT 0.0000 AFTER filled_price,
  ADD COLUMN estimated_costs_amount DECIMAL(18, 4) NOT NULL DEFAULT 0.0000 AFTER estimated_risk_amount,
  ADD COLUMN spread_legs_json JSON NULL AFTER estimated_costs_amount;

ALTER TABLE paper_positions
  ADD COLUMN trade_classification ENUM('PRIMARY_SETUP', 'COUNTER_DIRECTIONAL', 'EXPERIMENTAL') NOT NULL DEFAULT 'PRIMARY_SETUP' AFTER trading_plan_id,
  ADD COLUMN strategy_type ENUM('OPTIONS_BUYING', 'BULL_CALL_SPREAD', 'BEAR_CALL_SPREAD', 'BULL_PUT_SPREAD', 'BEAR_PUT_SPREAD', 'FUTURES', 'EQUITY') NOT NULL DEFAULT 'OPTIONS_BUYING' AFTER trade_classification,
  ADD COLUMN estimated_risk_amount DECIMAL(18, 4) NOT NULL DEFAULT 0.0000 AFTER target_price,
  ADD COLUMN estimated_costs_amount DECIMAL(18, 4) NOT NULL DEFAULT 0.0000 AFTER estimated_risk_amount,
  ADD COLUMN spread_legs_json JSON NULL AFTER estimated_costs_amount;

CREATE INDEX idx_trading_plans_active ON trading_plans (user_id, is_active);
CREATE INDEX idx_paper_positions_plan ON paper_positions (user_id, trading_plan_id);
