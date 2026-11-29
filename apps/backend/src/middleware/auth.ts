import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { UnauthorizedError } from '../utils/errors';
import type { UserRole } from '@ptrm/shared';

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      requestId?: string;
    }
  }
}

export const ACCESS_COOKIE_NAME = 'ptrm_access_token';
export const REFRESH_COOKIE_NAME = 'ptrm_refresh_token';

export function verifyAccessToken(token: string): AuthenticatedUser {
  const payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as jwt.JwtPayload;
  if (!payload.sub || !payload.email || !payload.role) {
    throw new UnauthorizedError('Invalid access token payload');
  }
  return {
    id: String(payload.sub),
    email: String(payload.email),
    role: payload.role as UserRole,
  };
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const cookieToken = req.cookies?.[ACCESS_COOKIE_NAME] as string | undefined;
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;

  const token = cookieToken || bearerToken;
  if (!token) {
    return next(new UnauthorizedError('Authentication required'));
  }

  try {
    req.user = verifyAccessToken(token);
    return next();
  } catch {
    return next(new UnauthorizedError('Invalid or expired access token'));
  }
}
