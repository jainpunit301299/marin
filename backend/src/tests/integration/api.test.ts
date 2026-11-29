import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { createAuthService } from '../../modules/auth/auth.service';
import type { IAuthRepository, SessionRecord, UserRecord } from '../../modules/auth/auth.repo';

describe('API integration & auth service', () => {
  const app = createApp();

  it('GET /api/v1/health and GET /api/health return Phase 1 PAPER mode metadata', async () => {
    for (const path of ['/api/v1/health', '/api/health']) {
      const res = await request(app).get(path);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.tradingMode).toBe('PAPER');
      expect(res.body.data.liveExecutionEnabled).toBe(false);
      expect(res.body.data.aiExecutionEnabled).toBe(false);
    }
  });

  it('returns structured JSON 404 for unknown /api routes instead of HTML', async () => {
    const res = await request(app).get('/api/unknown-endpoint-check');
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/application\/json/i);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('supports /api/* routes alongside /api/v1/* for unauthenticated guard', async () => {
    for (const endpoint of ['/api/trading-plans', '/api/plans', '/api/analytics/report']) {
      const res = await request(app).get(endpoint);
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    }
  });

  it('rejects unauthenticated access to protected routes', async () => {
    const res = await request(app).get('/api/v1/settings/risk-profiles');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('UNAUTHORIZED');

    for (const endpoint of [
      '/api/v1/paper/dashboard',
      '/api/v1/paper/orders',
      '/api/v1/paper/positions',
      '/api/v1/trading-plans',
      '/api/v1/trading-plans/active',
      '/api/v1/journal',
      '/api/v1/risk/status',
    ]) {
      const protectedRes = await request(app).get(endpoint);
      expect(protectedRes.status).toBe(401);
    }

    const previewAuthRes = await request(app).post('/api/v1/trading-plans/preview').send({});
    expect(previewAuthRes.status).toBe(401);

    const spreadAuthRes = await request(app).post('/api/v1/risk/validate-spread').send({});
    expect(spreadAuthRes.status).toBe(401);
  });

  it('validates auth payloads via Zod middleware', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'not-an-email',
      password: '123',
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('registers, logs in, and rotates refresh sessions cleanly with repository abstraction', async () => {
    const users = new Map<string, UserRecord>();
    const sessions = new Map<string, SessionRecord>();

    const memRepo: IAuthRepository = {
      async findUserByEmail(email) {
        return Array.from(users.values()).find((u) => u.email === email.toLowerCase()) ?? null;
      },
      async findUserById(id) {
        return users.get(id) ?? null;
      },
      async createUser(input) {
        const record: UserRecord = {
          id: input.id,
          email: input.email.toLowerCase(),
          fullName: input.fullName,
          passwordHash: input.passwordHash,
          role: input.role,
          isActive: true,
          lastLoginAt: null,
          createdAt: new Date().toISOString(),
        };
        users.set(record.id, record);
        return record;
      },
      async updateLastLogin(userId) {
        const u = users.get(userId);
        if (u) u.lastLoginAt = new Date().toISOString();
      },
      async createSession(input) {
        sessions.set(input.id, {
          id: input.id,
          userId: input.userId,
          refreshTokenHash: input.refreshTokenHash,
          expiresAt: input.expiresAt,
          revokedAt: null,
        });
      },
      async findSessionByTokenHash(tokenHash) {
        return Array.from(sessions.values()).find((s) => s.refreshTokenHash === tokenHash) ?? null;
      },
      async revokeSession(sessionId) {
        const s = sessions.get(sessionId);
        if (s) s.revokedAt = new Date();
      },
    };

    const service = createAuthService(memRepo);
    const reg = await service.register(
      {
        email: 'alpha@ptrm.local',
        fullName: 'Alpha Trader',
        password: 'StrongPassword1',
      },
      { ipAddress: '127.0.0.1' }
    );
    expect(reg.user.email).toBe('alpha@ptrm.local');
    expect(reg.accessToken).toBeTruthy();

    const refreshed = await service.refresh(reg.refreshToken, { ipAddress: '127.0.0.1' });
    expect(refreshed.refreshToken).not.toBe(reg.refreshToken);

    // Reusing old refresh token must fail
    await expect(service.refresh(reg.refreshToken, {})).rejects.toThrow(/revoked/i);
  });
});
