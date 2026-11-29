import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import mysql from 'mysql2/promise';
import { env } from '../config/env';
import { logger } from '../utils/logger';

async function openMigrationConnection(): Promise<mysql.Connection> {
  try {
    return await mysql.createConnection({
      host: env.DB_HOST,
      port: env.DB_PORT,
      user: env.DB_USER,
      password: env.DB_PASSWORD,
      database: env.DB_NAME,
      multipleStatements: true,
      timezone: 'Z',
    });
  } catch (err) {
    if ((err as { code?: string }).code !== 'ER_BAD_DB_ERROR') {
      throw err;
    }
    const conn = await mysql.createConnection({
      host: env.DB_HOST,
      port: env.DB_PORT,
      user: env.DB_USER,
      password: env.DB_PASSWORD,
      multipleStatements: true,
      timezone: 'Z',
    });
    await conn.query(
      `CREATE DATABASE IF NOT EXISTS \`${env.DB_NAME.replace(/`/g, '')}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`
    );
    await conn.changeUser({ database: env.DB_NAME });
    return conn;
  }
}

export async function runMigrations(): Promise<void> {
  const migrationsDir = path.resolve(__dirname, 'migrations');
  const files = (await fs.readdir(migrationsDir))
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const connection = await openMigrationConnection();

  try {
    await connection.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version VARCHAR(128) NOT NULL,
        checksum CHAR(64) NOT NULL,
        applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (version)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    const [appliedRows] = await connection.query<mysql.RowDataPacket[]>(
      'SELECT version, checksum FROM schema_migrations'
    );
    const appliedMap = new Map<string, string>(
      appliedRows.map((row) => [String(row.version), String(row.checksum)])
    );

    for (const file of files) {
      const fullPath = path.join(migrationsDir, file);
      const sql = await fs.readFile(fullPath, 'utf8');
      const checksum = crypto.createHash('sha256').update(sql).digest('hex');

      const existingChecksum = appliedMap.get(file);
      if (existingChecksum) {
        if (existingChecksum !== checksum) {
          throw new Error(`Checksum mismatch for already-applied migration: ${file}`);
        }
        logger.info(`Skipping already applied migration`, { file });
        continue;
      }

      logger.info(`Applying migration`, { file });
      await connection.query(sql);
      await connection.execute(
        'INSERT INTO schema_migrations (version, checksum) VALUES (?, ?)',
        [file, checksum]
      );
      logger.info(`Migration applied successfully`, { file });
    }
  } finally {
    await connection.end();
  }
}

if (require.main === module) {
  runMigrations()
    .then(() => {
      logger.info('All migrations completed.');
      process.exit(0);
    })
    .catch((err) => {
      logger.error('Migration failed', { error: (err as Error).message });
      process.exit(1);
    });
}
