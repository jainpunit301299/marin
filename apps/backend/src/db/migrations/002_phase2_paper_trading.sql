-- PTRM Phase 2 Migration: Paper Trading, Daily Risk Snapshots & Enhanced Journal

CREATE TABLE IF NOT EXISTS daily_risk_snapshots (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  trade_date DATE NOT NULL,
  realized_pnl DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
  peak_realized_pnl DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
  trades_count INT NOT NULL DEFAULT 0,
  profit_lock_triggered TINYINT(1) NOT NULL DEFAULT 0,
  daily_loss_locked TINYINT(1) NOT NULL DEFAULT 0,
  locked_reason VARCHAR(255) NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_daily_risk_user_date (user_id, trade_date),
  CONSTRAINT fk_daily_risk_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE paper_positions
  ADD COLUMN risk_profile_id CHAR(36) NULL AFTER user_id,
  ADD COLUMN trading_plan_id CHAR(36) NULL AFTER risk_profile_id,
  ADD COLUMN strike_price DECIMAL(14, 2) NULL AFTER instrument_type,
  ADD COLUMN expiry_date DATE NULL AFTER strike_price,
  ADD COLUMN lot_size INT NOT NULL DEFAULT 1 AFTER quantity,
  ADD COLUMN last_price DECIMAL(18, 4) NOT NULL DEFAULT 0.0000 AFTER average_price,
  ADD COLUMN stop_loss_price DECIMAL(18, 4) NULL AFTER last_price,
  ADD COLUMN target_price DECIMAL(18, 4) NULL AFTER stop_loss_price;

ALTER TABLE journal_entries
  ADD COLUMN title VARCHAR(160) NULL AFTER entry_date,
  ADD COLUMN rule_adherence ENUM('FOLLOWED', 'MINOR_DEVIATION', 'BROKEN') NOT NULL DEFAULT 'FOLLOWED' AFTER emotion_tag,
  ADD COLUMN pnl_snapshot DECIMAL(18, 4) NULL AFTER rule_adherence;
