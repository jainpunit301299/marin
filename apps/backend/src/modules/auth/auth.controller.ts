import type { Request, Response, NextFunction } from 'express';
import { env } from '../../config/env';
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from '../../middleware/auth';
import { authService } from './auth.service';
import type { ApiResponse, AuthResponse, UserProfile } from '@ptrm/shared';

function setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
  const isProd = env.NODE_ENV === 'production';

  res.cookie(ACCESS_COOKIE_NAME, accessToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    maxAge: 15 * 60 * 1000,
    path: '/',
  });

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/api/v1/auth',
  });
}

function clearAuthCookies(res: Response): void {
  res.clearCookie(ACCESS_COOKIE_NAME, { path: '/' });
  res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
}

export const authController = {
  async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await authService.register(req.body, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      setAuthCookies(res, result.accessToken, result.refreshToken);
      const payload: ApiResponse<AuthResponse> = {
        success: true,
        data: {
          user: result.user,
          accessTokenExpiresAt: result.accessTokenExpiresAt,
        },
        timestamp: new Date().toISOString(),
      };
      res.status(201).json(payload);
    } catch (err) {
      next(err);
    }
  },

  async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await authService.login(req.body, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      setAuthCookies(res, result.accessToken, result.refreshToken);
      const payload: ApiResponse<AuthResponse> = {
        success: true,
        data: {
          user: result.user,
          accessTokenExpiresAt: result.accessTokenExpiresAt,
        },
        timestamp: new Date().toISOString(),
      };
      res.json(payload);
    } catch (err) {
      next(err);
    }
  },

  async refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
      const result = await authService.refresh(refreshToken, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      setAuthCookies(res, result.accessToken, result.refreshToken);
      const payload: ApiResponse<AuthResponse> = {
        success: true,
        data: {
          user: result.user,
          accessTokenExpiresAt: result.accessTokenExpiresAt,
        },
        timestamp: new Date().toISOString(),
      };
      res.json(payload);
    } catch (err) {
      next(err);
    }
  },

  async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
      await authService.logout(refreshToken, req.user?.id, req.ip);
      clearAuthCookies(res);
      res.json({
        success: true,
        data: { loggedOut: true },
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  },

  async me(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await authService.getProfile(req.user!.id);
      const payload: ApiResponse<UserProfile> = {
        success: true,
        data: user,
        timestamp: new Date().toISOString(),
      };
      res.json(payload);
    } catch (err) {
      next(err);
    }
  },
};
