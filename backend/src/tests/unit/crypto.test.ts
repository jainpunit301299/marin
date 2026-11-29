import { describe, expect, it } from 'vitest';
import {
  decryptSecret,
  encryptSecret,
  hashPassword,
  maskSecret,
  verifyPassword,
} from '../../utils/crypto';

const TEST_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

describe('crypto utilities', () => {
  it('encrypts and decrypts secrets with AES-256-GCM', () => {
    const secret = 'sk-ant-api03-test-secret-key-9876';
    const encrypted = encryptSecret(secret, TEST_KEY);
    expect(encrypted).not.toContain(secret);
    expect(encrypted.split(':')).toHaveLength(3);
    expect(decryptSecret(encrypted, TEST_KEY)).toBe(secret);
  });

  it('rejects tampered ciphertext', () => {
    const encrypted = encryptSecret('secret-token', TEST_KEY);
    const parts = encrypted.split(':');
    const tampered = `${parts[0]}:${parts[1]}:deadbeef`;
    expect(() => decryptSecret(tampered, TEST_KEY)).toThrow();
  });

  it('masks secrets to last 4 characters', () => {
    expect(maskSecret('abcdef1234')).toBe('****1234');
    expect(maskSecret('abc')).toBe('****');
  });

  it('hashes and verifies passwords via scrypt', async () => {
    const hash = await hashPassword('TraderPass@2026');
    expect(hash).toContain(':');
    expect(await verifyPassword('TraderPass@2026', hash)).toBe(true);
    expect(await verifyPassword('WrongPass@2026', hash)).toBe(false);
  });
});
