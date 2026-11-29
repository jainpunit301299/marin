import type { RowDataPacket } from 'mysql2/promise';
import { executeStatement, queryRows } from '../../db/pool';
import type { UserProfile, UserRole } from '../../shared';

export interface UserRecord extends UserProfile {
  passwordHash: string;
}

export interface SessionRecord {
  id: string;
  userId: string;
  refreshTokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

interface UserRow extends RowDataPacket {
  id: string;
  email: string;
  full_name: string;
  password_hash: string;
  role: UserRole;
  is_active: number;
  last_login_at: Date | string | null;
  created_at: Date | string;
}

interface SessionRow extends RowDataPacket {
  id: string;
  user_id: string;
  refresh_token_hash: string;
  expires_at: Date | string;
  revoked_at: Date | string | null;
}

function mapUserRow(row: UserRow): UserRecord {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    passwordHash: row.password_hash,
    role: row.role,
    isActive: Boolean(row.is_active),
    lastLoginAt: row.last_login_at ? new Date(row.last_login_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export interface IAuthRepository {
  findUserByEmail(email: string): Promise<UserRecord | null>;
  findUserById(id: string): Promise<UserRecord | null>;
  createUser(input: {
    id: string;
    email: string;
    fullName: string;
    passwordHash: string;
    role: UserRole;
  }): Promise<UserRecord>;
  updateLastLogin(userId: string): Promise<void>;
  createSession(input: {
    id: string;
    userId: string;
    refreshTokenHash: string;
    userAgent?: string | null;
    ipAddress?: string | null;
    expiresAt: Date;
  }): Promise<void>;
  findSessionByTokenHash(tokenHash: string): Promise<SessionRecord | null>;
  revokeSession(sessionId: string): Promise<void>;
}

export const authRepo: IAuthRepository = {
  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const rows = await queryRows<UserRow[]>(
      `SELECT id, email, full_name, password_hash, role, is_active, last_login_at, created_at
       FROM users WHERE email = ? LIMIT 1`,
      [email.toLowerCase()]
    );
    return rows[0] ? mapUserRow(rows[0]) : null;
  },

  async findUserById(id: string): Promise<UserRecord | null> {
    const rows = await queryRows<UserRow[]>(
      `SELECT id, email, full_name, password_hash, role, is_active, last_login_at, created_at
       FROM users WHERE id = ? LIMIT 1`,
      [id]
    );
    return rows[0] ? mapUserRow(rows[0]) : null;
  },

  async createUser(input): Promise<UserRecord> {
    await executeStatement(
      `INSERT INTO users (id, email, full_name, password_hash, role, is_active)
       VALUES (?, ?, ?, ?, ?, 1)`,
      [input.id, input.email.toLowerCase(), input.fullName, input.passwordHash, input.role]
    );
    const created = await this.findUserById(input.id);
    if (!created) {
      throw new Error('Failed to load newly created user');
    }
    return created;
  },

  async updateLastLogin(userId: string): Promise<void> {
    await executeStatement(`UPDATE users SET last_login_at = CURRENT_TIMESTAMP(3) WHERE id = ?`, [
      userId,
    ]);
  },

  async createSession(input): Promise<void> {
    await executeStatement(
      `INSERT INTO user_sessions (id, user_id, refresh_token_hash, user_agent, ip_address, expires_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        input.id,
        input.userId,
        input.refreshTokenHash,
        input.userAgent ?? null,
        input.ipAddress ?? null,
        input.expiresAt,
      ]
    );
  },

  async findSessionByTokenHash(tokenHash: string): Promise<SessionRecord | null> {
    const rows = await queryRows<SessionRow[]>(
      `SELECT id, user_id, refresh_token_hash, expires_at, revoked_at
       FROM user_sessions WHERE refresh_token_hash = ? LIMIT 1`,
      [tokenHash]
    );
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      userId: row.user_id,
      refreshTokenHash: row.refresh_token_hash,
      expiresAt: new Date(row.expires_at),
      revokedAt: row.revoked_at ? new Date(row.revoked_at) : null,
    };
  },

  async revokeSession(sessionId: string): Promise<void> {
    await executeStatement(
      `UPDATE user_sessions SET revoked_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
      [sessionId]
    );
  },
};
