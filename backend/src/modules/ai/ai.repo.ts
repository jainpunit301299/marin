import crypto from 'crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { executeStatement, queryRows } from '../../db/pool';
import type { AIProviderConfigView, AIProviderId, AIProviderSettings } from '../../shared';

interface AIProviderRow extends RowDataPacket {
  id: string;
  user_id: string;
  provider_id: AIProviderId;
  display_name: string;
  model_id: string;
  encrypted_api_key: string | null;
  key_hint: string | null;
  settings_json: string | AIProviderSettings;
  is_default: number;
  is_enabled: number;
  updated_at: Date | string;
}

export interface AIProviderInternalRecord extends AIProviderConfigView {
  encryptedApiKey: string | null;
}

function mapRow(row: AIProviderRow): AIProviderInternalRecord {
  const settings =
    typeof row.settings_json === 'string'
      ? (JSON.parse(row.settings_json) as AIProviderSettings)
      : row.settings_json ?? {};

  return {
    id: row.id,
    providerId: row.provider_id,
    displayName: row.display_name,
    modelId: row.model_id,
    hasApiKey: Boolean(row.encrypted_api_key),
    keyHint: row.key_hint,
    settings,
    isDefault: Boolean(row.is_default),
    isEnabled: Boolean(row.is_enabled),
    updatedAt: new Date(row.updated_at).toISOString(),
    encryptedApiKey: row.encrypted_api_key,
  };
}

export const aiRepo = {
  async listByUser(userId: string): Promise<AIProviderInternalRecord[]> {
    const rows = await queryRows<AIProviderRow[]>(
      `SELECT * FROM ai_provider_configs WHERE user_id = ? ORDER BY is_default DESC, updated_at DESC`,
      [userId]
    );
    return rows.map(mapRow);
  },

  async findByIdAndUser(id: string, userId: string): Promise<AIProviderInternalRecord | null> {
    const rows = await queryRows<AIProviderRow[]>(
      `SELECT * FROM ai_provider_configs WHERE id = ? AND user_id = ? LIMIT 1`,
      [id, userId]
    );
    return rows[0] ? mapRow(rows[0]) : null;
  },

  async create(
    userId: string,
    input: {
      providerId: AIProviderId;
      displayName: string;
      modelId: string;
      encryptedApiKey: string | null;
      keyHint: string | null;
      settings: AIProviderSettings;
      isDefault: boolean;
      isEnabled: boolean;
    }
  ): Promise<AIProviderInternalRecord> {
    const id = crypto.randomUUID();
    if (input.isDefault) {
      await executeStatement(`UPDATE ai_provider_configs SET is_default = 0 WHERE user_id = ?`, [
        userId,
      ]);
    }
    await executeStatement(
      `INSERT INTO ai_provider_configs
        (id, user_id, provider_id, display_name, model_id, encrypted_api_key, key_hint, settings_json, is_default, is_enabled)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        userId,
        input.providerId,
        input.displayName,
        input.modelId,
        input.encryptedApiKey,
        input.keyHint,
        JSON.stringify(input.settings ?? {}),
        input.isDefault ? 1 : 0,
        input.isEnabled ? 1 : 0,
      ]
    );
    const created = await this.findByIdAndUser(id, userId);
    if (!created) throw new Error('Failed to load created AI provider config');
    return created;
  },

  async update(
    id: string,
    userId: string,
    input: {
      providerId: AIProviderId;
      displayName: string;
      modelId: string;
      encryptedApiKey?: string | null;
      keyHint?: string | null;
      settings: AIProviderSettings;
      isDefault: boolean;
      isEnabled: boolean;
    }
  ): Promise<AIProviderInternalRecord | null> {
    const existing = await this.findByIdAndUser(id, userId);
    if (!existing) return null;

    if (input.isDefault) {
      await executeStatement(
        `UPDATE ai_provider_configs SET is_default = 0 WHERE user_id = ? AND id <> ?`,
        [userId, id]
      );
    }

    const nextEncrypted =
      input.encryptedApiKey !== undefined ? input.encryptedApiKey : existing.encryptedApiKey;
    const nextHint = input.keyHint !== undefined ? input.keyHint : existing.keyHint;

    await executeStatement(
      `UPDATE ai_provider_configs SET
        provider_id = ?,
        display_name = ?,
        model_id = ?,
        encrypted_api_key = ?,
        key_hint = ?,
        settings_json = ?,
        is_default = ?,
        is_enabled = ?
       WHERE id = ? AND user_id = ?`,
      [
        input.providerId,
        input.displayName,
        input.modelId,
        nextEncrypted,
        nextHint,
        JSON.stringify(input.settings ?? {}),
        input.isDefault ? 1 : 0,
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
    await executeStatement(`DELETE FROM ai_provider_configs WHERE id = ? AND user_id = ?`, [
      id,
      userId,
    ]);
    return true;
  },
};
