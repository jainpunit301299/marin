import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env';
import { hashPassword, sha256, verifyPassword } from '../../utils/crypto';
import { ConflictError, UnauthorizedError } from '../../utils/errors';
import { auditService } from '../audit/audit.service';
import { authRepo, type IAuthRepository, type UserRecord } from './auth.repo';
import type { LoginPayload, RegisterPayload, UserProfile } from '@ptrm/shared';

function toUserProfile(record: UserRecord): UserProfile {
  return {
    id: record.id,
    email: record.email,
    fullName: record.fullName,
    role: record.role,
    isActive: record.isActive,
    lastLoginAt: record.lastLoginAt,
    createdAt: record.createdAt,
  };
}

function signAccessToken(user: UserRecord): { token: string; expiresAt: string } {
  const token = jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
    },
    env.JWT_ACCESS_SECRET,
    { expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'] }
  );
  const decoded = jwt.decode(token) as jwt.JwtPayload | null;
  const expiresAt = decoded?.exp
    ? new Date(decoded.exp * 1000).toISOString()
    : new Date(Date.now() + 15 * 60 * 1000).toISOString();
  return { token, expiresAt };
}

function signRefreshToken(userId: string, sessionId: string): { token: string; expiresAt: Date } {
  const token = jwt.sign({ sub: userId, jti: sessionId }, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
  const decoded = jwt.decode(token) as jwt.JwtPayload | null;
  const expiresAt = decoded?.exp
    ? new Date(decoded.exp * 1000)
    : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  return { token, expiresAt };
}

export function createAuthService(repo: IAuthRepository = authRepo) {
  return {
    async register(
      payload: RegisterPayload,
      meta: { ipAddress?: string; userAgent?: string }
    ): Promise<{
      user: UserProfile;
      accessToken: string;
      refreshToken: string;
      accessTokenExpiresAt: string;
    }> {
      const existing = await repo.findUserByEmail(payload.email);
      if (existing) {
        throw new ConflictError('An account with this email already exists');
      }

      const userId = crypto.randomUUID();
      const passwordHash = await hashPassword(payload.password);
      const user = await repo.createUser({
        id: userId,
        email: payload.email,
        fullName: payload.fullName,
        passwordHash,
        role: 'TRADER',
      });

      const sessionId = crypto.randomUUID();
      const access = signAccessToken(user);
      const refresh = signRefreshToken(user.id, sessionId);

      await repo.createSession({
        id: sessionId,
        userId: user.id,
        refreshTokenHash: sha256(refresh.token),
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        expiresAt: refresh.expiresAt,
      });

      await auditService.record({
        userId: user.id,
        actorType: 'USER',
        action: 'USER_REGISTERED',
        resourceType: 'USER',
        resourceId: user.id,
        ipAddress: meta.ipAddress,
      });

      return {
        user: toUserProfile(user),
        accessToken: access.token,
        refreshToken: refresh.token,
        accessTokenExpiresAt: access.expiresAt,
      };
    },

    async login(
      payload: LoginPayload,
      meta: { ipAddress?: string; userAgent?: string }
    ): Promise<{
      user: UserProfile;
      accessToken: string;
      refreshToken: string;
      accessTokenExpiresAt: string;
    }> {
      const user = await repo.findUserByEmail(payload.email);
      if (!user || !user.isActive) {
        await auditService.record({
          actorType: 'SYSTEM',
          action: 'LOGIN_FAILED',
          resourceType: 'AUTH',
          severity: 'WARN',
          metadata: { email: payload.email.toLowerCase(), reason: 'USER_NOT_FOUND_OR_INACTIVE' },
          ipAddress: meta.ipAddress,
        });
        throw new UnauthorizedError('Invalid email or password');
      }

      const valid = await verifyPassword(payload.password, user.passwordHash);
      if (!valid) {
        await auditService.record({
          userId: user.id,
          actorType: 'SYSTEM',
          action: 'LOGIN_FAILED',
          resourceType: 'AUTH',
          severity: 'WARN',
          metadata: { reason: 'INVALID_PASSWORD' },
          ipAddress: meta.ipAddress,
        });
        throw new UnauthorizedError('Invalid email or password');
      }

      await repo.updateLastLogin(user.id);
      const sessionId = crypto.randomUUID();
      const access = signAccessToken(user);
      const refresh = signRefreshToken(user.id, sessionId);

      await repo.createSession({
        id: sessionId,
        userId: user.id,
        refreshTokenHash: sha256(refresh.token),
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        expiresAt: refresh.expiresAt,
      });

      await auditService.record({
        userId: user.id,
        actorType: 'USER',
        action: 'USER_LOGGED_IN',
        resourceType: 'SESSION',
        resourceId: sessionId,
        ipAddress: meta.ipAddress,
      });

      return {
        user: toUserProfile(user),
        accessToken: access.token,
        refreshToken: refresh.token,
        accessTokenExpiresAt: access.expiresAt,
      };
    },

    async refresh(
      rawRefreshToken: string | undefined,
      meta: { ipAddress?: string; userAgent?: string }
    ): Promise<{
      user: UserProfile;
      accessToken: string;
      refreshToken: string;
      accessTokenExpiresAt: string;
    }> {
      if (!rawRefreshToken) {
        throw new UnauthorizedError('Refresh token missing');
      }

      let decoded: jwt.JwtPayload;
      try {
        decoded = jwt.verify(rawRefreshToken, env.JWT_REFRESH_SECRET) as jwt.JwtPayload;
      } catch {
        throw new UnauthorizedError('Invalid or expired refresh token');
      }

      const session = await repo.findSessionByTokenHash(sha256(rawRefreshToken));
      if (
        !session ||
        session.revokedAt ||
        session.expiresAt.getTime() < Date.now() ||
        String(decoded.jti) !== session.id ||
        String(decoded.sub) !== session.userId
      ) {
        throw new UnauthorizedError('Session has been revoked or expired');
      }

      const user = await repo.findUserById(String(decoded.sub));
      if (!user || !user.isActive) {
        throw new UnauthorizedError('User account inactive');
      }

      // Rotate refresh token
      await repo.revokeSession(session.id);
      const newSessionId = crypto.randomUUID();
      const access = signAccessToken(user);
      const nextRefresh = signRefreshToken(user.id, newSessionId);

      await repo.createSession({
        id: newSessionId,
        userId: user.id,
        refreshTokenHash: sha256(nextRefresh.token),
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        expiresAt: nextRefresh.expiresAt,
      });

      return {
        user: toUserProfile(user),
        accessToken: access.token,
        refreshToken: nextRefresh.token,
        accessTokenExpiresAt: access.expiresAt,
      };
    },

    async logout(rawRefreshToken: string | undefined, userId?: string, ipAddress?: string): Promise<void> {
      let resolvedUserId = userId;
      if (rawRefreshToken) {
        const session = await repo.findSessionByTokenHash(sha256(rawRefreshToken));
        if (session) {
          resolvedUserId = resolvedUserId ?? session.userId;
          if (!session.revokedAt) {
            await repo.revokeSession(session.id);
          }
        }
      }
      if (resolvedUserId) {
        await auditService.record({
          userId: resolvedUserId,
          actorType: 'USER',
          action: 'USER_LOGGED_OUT',
          resourceType: 'SESSION',
          ipAddress,
        });
      }
    },

    async getProfile(userId: string): Promise<UserProfile> {
      const user = await repo.findUserById(userId);
      if (!user || !user.isActive) {
        throw new UnauthorizedError('User not found');
      }
      return toUserProfile(user);
    },
  };
}

export const authService = createAuthService();
