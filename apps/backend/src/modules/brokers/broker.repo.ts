import crypto from 'crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { executeStatement, queryRows } from '../../db/pool';
import type {
  BrokerCapabilities,
  BrokerConnectionStatus,
  BrokerConnectionView,
  BrokerEnvironment,
  BrokerId,
} from '@ptrm/shared';

interface BrokerRow extends RowDataPacket {
  id: string;
  user_id: string;
  broker_id: BrokerId;
  display_name: string;
  environment: BrokerEnvironment;
  encrypted_credentials: string | null;
  credential_hint: string | null;
  account_config_json: string | Record<string, unknown>;
  capabilities_json: string | BrokerCapabilities;
  connection_status: BrokerConnectionStatus;
  is_enabled: number;
  last_verified_at: Date | string | null;
  updated_at: Date | string;
}

export interface BrokerInternalRecord extends BrokerConnectionView {
  encryptedCredentials: string | null;
}

function parseJson<T>(val: string | T): T {
  return typeof val === 'string' ? (JSON.parse(val) as T) : val;
}

function mapRow(row: BrokerRow): BrokerInternalRecord {
  return {
    id: row.id,
    brokerId: row.broker_id,
    displayName: row.display_name,
    environment: row.environment,
    hasCredentials: Boolean(row.encrypted_credentials),
    credentialHint: row.credential_hint,
    accountConfig: parseJson<Record<string, unknown>>(row.account_config_json) ?? {},
    capabilities: parseJson<BrokerCapabilities>(row.capabilities_json),
    connectionStatus: row.connection_status,
    isEnabled: Boolean(row.is_enabled),
    lastVerifiedAt: row.last_verified_at ? new Date(row.last_verified_at).toISOString() : null,
    updatedAt: new Date(row.updated_at).toISOString(),
    encryptedCredentials: row.encrypted_credentials,
  };
}

export const brokerRepo = {
  async listByUser(userId: string): Promise<BrokerInternalRecord[]> {
    const rows = await queryRows<BrokerRow[]>(
      `SELECT * FROM broker_connections WHERE user_id = ? ORDER BY updated_at DESC`,
      [userId]
    );
    return rows.map(mapRow);
  },

  async findByIdAndUser(id: string, userId: string): Promise<BrokerInternalRecord | null> {
    const rows = await queryRows<BrokerRow[]>(
      `SELECT * FROM broker_connections WHERE id = ? AND user_id = ? LIMIT 1`,
      [id, userId]
    );
    return rows[0] ? mapRow(rows[0]) : null;
  },

  async create(
    userId: string,
    input: {
      brokerId: BrokerId;
      displayName: string;
      environment: BrokerEnvironment;
      encryptedCredentials: string | null;
      credentialHint: string | null;
      accountConfig: Record<string, unknown>;
      capabilities: BrokerCapabilities;
      connectionStatus: BrokerConnectionStatus;
      isEnabled: boolean;
    }
  ): Promise<BrokerInternalRecord> {
    const id = crypto.randomUUID();
    await executeStatement(
      `INSERT INTO broker_connections
        (id, user_id, broker_id, display_name, environment, encrypted_credentials, credential_hint, account_config_json, capabilities_json, connection_status, is_enabled)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        userId,
        input.brokerId,
        input.displayName,
        input.environment,
        input.encryptedCredentials,
        input.credentialHint,
        JSON.stringify(input.accountConfig ?? {}),
        JSON.stringify(input.capabilities),
        input.connectionStatus,
        input.isEnabled ? 1 : 0,
      ]
    );
    const created = await this.findByIdAndUser(id, userId);
    if (!created) throw new Error('Failed to load created broker connection');
    return created;
  },

  async update(
    id: string,
    userId: string,
    input: {
      brokerId: BrokerId;
      displayName: string;
      environment: BrokerEnvironment;
      encryptedCredentials?: string | null;
      credentialHint?: string | null;
      accountConfig: Record<string, unknown>;
      capabilities: BrokerCapabilities;
      connectionStatus: BrokerConnectionStatus;
      isEnabled: boolean;
    }
  ): Promise<BrokerInternalRecord | null> {
    const existing = await this.findByIdAndUser(id, userId);
    if (!existing) return null;

    const nextEncrypted =
      input.encryptedCredentials !== undefined
        ? input.encryptedCredentials
        : existing.encryptedCredentials;
    const nextHint =
      input.credentialHint !== undefined ? input.credentialHint : existing.credentialHint;

    await executeStatement(
      `UPDATE broker_connections SET
        broker_id = ?,
        display_name = ?,
        environment = ?,
        encrypted_credentials = ?,
        credential_hint = ?,
        account_config_json = ?,
        capabilities_json = ?,
        connection_status = ?,
        is_enabled = ?
       WHERE id = ? AND user_id = ?`,
      [
        input.brokerId,
        input.displayName,
        input.environment,
        nextEncrypted,
        nextHint,
        JSON.stringify(input.accountConfig ?? {}),
        JSON.stringify(input.capabilities),
        input.connectionStatus,
        input.isEnabled ? 1 : 0,
        id,
        userId,
      ]
    );
    return this.findByIdAndUser(id, userId);
  },

  async remove(id: string, userId: string): Promise<boolean> {
    const existing = await this.findByIdAndUser(id, userId);
    if (!existing) return false;
    await executeStatement(`DELETE FROM broker_connections WHERE id = ? AND user_id = ?`, [
      id,
      userId,
    ]);
    return true;
  },
};
