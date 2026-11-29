import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../config/env';

describe('environment configuration', () => {
  it('parses valid defaults cleanly', () => {
    const parsed = parseEnv({});
    expect(parsed.TRADING_MODE).toBe('PAPER');
    expect(parsed.PORT).toBe(4000);
  });

  it('rejects invalid ENCRYPTION_KEY length', () => {
    expect(() =>
      parseEnv({
        ENCRYPTION_KEY: 'too_short',
      })
    ).toThrow(/ENCRYPTION_KEY/);
  });

  it('rejects non-PAPER TRADING_MODE in Phase 1', () => {
    expect(() =>
      parseEnv({
        TRADING_MODE: 'LIVE',
      })
    ).toThrow();
  });
});
