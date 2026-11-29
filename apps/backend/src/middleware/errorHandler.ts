import type { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/errors';
import { logger } from '../utils/logger';
import type { ApiResponse } from '@ptrm/shared';

export function notFoundHandler(req: Request, res: Response): void {
  const payload: ApiResponse<never> = {
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: `Route not found: ${req.method} ${req.originalUrl}`,
      requestId: req.requestId,
    },
    timestamp: new Date().toISOString(),
  };
  res.status(404).json(payload);
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    if (!err.isOperational || err.statusCode >= 500) {
      logger.error(err.message, {
        code: err.code,
        statusCode: err.statusCode,
        path: req.originalUrl,
        requestId: req.requestId,
      });
    }
    const payload: ApiResponse<never> = {
      success: false,
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
        requestId: req.requestId,
      },
      timestamp: new Date().toISOString(),
    };
    res.status(err.statusCode).json(payload);
    return;
  }

  logger.error('Unhandled unexpected error', {
    error: err instanceof Error ? err.message : String(err),
    path: req.originalUrl,
    requestId: req.requestId,
  });

  const payload: ApiResponse<never> = {
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected internal error occurred',
      requestId: req.requestId,
    },
    timestamp: new Date().toISOString(),
  };
  res.status(500).json(payload);
}
