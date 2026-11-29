import crypto from 'crypto';
import { getPool, closePool } from './pool';
import { hashPassword } from '../utils/crypto';
import { logger } from '../utils/logger';
import type { RowDataPacket } from 'mysql2/promise';

export async function runSeed(): Promise<void> {
  const pool = getPool();
  const devEmail = 'trader@ptrm.local';
  const devPassword = 'PtrmDev@2026';

  const [existing] = await pool.execute<RowDataPacket[]>(
    'SELECT id FROM users WHERE email = ? LIMIT 1',
    [devEmail]
  );

  let userId: string;
  if (existing.length > 0 && existing[0]) {
    userId = String(existing[0].id);
    logger.info('Dev seed user already exists', { email: devEmail });
  } else {
    userId = crypto.randomUUID();
    const passwordHash = await hashPassword(devPassword);
    await pool.execute(
      `INSERT INTO users (id, email, full_name, password_hash, role, is_active)
       VALUES (?, ?, ?, ?, 'TRADER', 1)`,
      [userId, devEmail, 'PTRM Paper Trader', passwordHash]
    );
    logger.info('Created dev seed user', { email: devEmail });
  }

  const [profiles] = await pool.execute<RowDataPacket[]>(
    'SELECT id FROM trading_risk_profiles WHERE user_id = ? LIMIT 1',
    [userId]
  );

  if (profiles.length === 0) {
    const profileId = crypto.randomUUID();
    // Explicitly labeled dev seed profile; all parameters remain user-configurable in DB
    await pool.execute(
      `INSERT INTO trading_risk_profiles (
        id, user_id, profile_name, trading_mode, base_currency,
        capital_allocated, max_daily_loss_pct, max_daily_loss_abs,
        max_risk_per_trade_pct, max_open_positions, max_trades_per_day,
        profit_lock_enabled, profit_lock_trigger_pct, trailing_drawdown_pct,
        custom_rules_json, is_active
      ) VALUES (?, ?, ?, 'PAPER', 'INR', NULL, NULL, NULL, NULL, NULL, NULL, 0, NULL, NULL, ?, 1)`,
      [
        profileId,
        userId,
        'Default Paper Profile (Unconfigured Limits)',
        JSON.stringify({ note: 'Configure your personal risk limits via Risk Profile Settings.' }),
      ]
    );
    logger.info('Seeded blank configurable PAPER risk profile', { profileId });
  }

  await pool.execute(
    `INSERT INTO audit_logs (user_id, actor_type, action, resource_type, resource_id, severity, metadata_json)
     VALUES (?, 'SYSTEM', 'DEV_SEED_EXECUTED', 'SYSTEM', NULL, 'INFO', ?)`,
    [userId, JSON.stringify({ phase: 'foundation', mode: 'PAPER' })]
  );
}

if (require.main === module) {
  runSeed()
    .then(async () => {
      await closePool();
      logger.info('Development seed completed.');
      process.exit(0);
    })
    .catch(async (err) => {
      logger.error('Development seed failed', { error: (err as Error).message });
      await closePool();
      process.exit(1);
    });
}
