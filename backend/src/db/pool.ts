import mysql, { type Pool, type PoolConnection, type RowDataPacket } from 'mysql2/promise';
import { env } from '../config/env';
import { DatabaseUnavailableError } from '../utils/errors';
import { logger } from '../utils/logger';

let pool: Pool | null = null;

export function getPool(): Pool {
  if (!pool) {
    pool = mysql.createPool({
      host: env.DB_HOST,
      port: env.DB_PORT,
      user: env.DB_USER,
      password: env.DB_PASSWORD,
      database: env.DB_NAME,
      waitForConnections: true,
      connectionLimit: env.DB_CONNECTION_LIMIT,
      queueLimit: 0,
      timezone: 'Z',
      dateStrings: ['DATE'],
      decimalNumbers: true,
    });
  }
  return pool;
}

type SqlParams = Parameters<Pool['execute']>[1];

function handleDbError(err: unknown, context: string): never {
  const code = (err as { code?: string }).code;
  if (
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'ETIMEDOUT' ||
    code === 'PROTOCOL_CONNECTION_LOST' ||
    code === 'ER_ACCESS_DENIED_ERROR' ||
    code === 'ER_BAD_DB_ERROR'
  ) {
    logger.error(`Database connection error during ${context}`, { code });
    throw new DatabaseUnavailableError(
      'MySQL database is unavailable. Check connection and migrations.'
    );
  }
  throw err;
}

export async function queryRows<T extends RowDataPacket[]>(
  sql: string,
  params: SqlParams = []
): Promise<T> {
  try {
    const [rows] = await getPool().execute<T>(sql, params);
    return rows;
  } catch (err) {
    handleDbError(err, 'query');
  }
}

export async function executeStatement(sql: string, params: SqlParams = []): Promise<void> {
  try {
    await getPool().execute(sql, params);
  } catch (err) {
    handleDbError(err, 'statement');
  }
}

export async function withTransaction<T>(fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
  let conn: PoolConnection;
  try {
    conn = await getPool().getConnection();
  } catch (err) {
    handleDbError(err, 'transaction_connect');
  }
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback().catch(() => undefined);
    handleDbError(err, 'transaction');
  } finally {
    conn.release();
  }
}

export async function checkDatabaseHealth(): Promise<{
  connected: boolean;
  latencyMs?: number;
  error?: string;
}> {
  const start = Date.now();
  try {
    await getPool().query('SELECT 1');
    return {
      connected: true,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      connected: false,
      error: (err as Error).message || 'Unable to connect to MySQL',
    };
  }
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
