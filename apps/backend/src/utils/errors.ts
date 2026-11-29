import type { ErrorCode } from '@ptrm/shared';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly details?: unknown;
  public readonly isOperational: boolean;

  constructor(
    message: string,
    statusCode: number,
    code: ErrorCode,
    details?: unknown,
    isOperational = true
  ) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = isOperational;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Validation failed', details?: unknown) {
    super(message, 400, 'VALIDATION_ERROR', details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super(message, 401, 'UNAUTHORIZED');
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Access denied') {
    super(message, 403, 'FORBIDDEN');
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, 404, 'NOT_FOUND');
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource already exists') {
    super(message, 409, 'CONFLICT');
  }
}

export class FeatureDisabledError extends AppError {
  constructor(message = 'Feature is disabled in the current phase') {
    super(message, 403, 'FEATURE_DISABLED');
  }
}

export class DatabaseUnavailableError extends AppError {
  constructor(message = 'Database service is unavailable', details?: unknown) {
    super(message, 503, 'DATABASE_UNAVAILABLE', details);
  }
}

export class ProviderError extends AppError {
  constructor(
    message: string,
    code:
      | 'PROVIDER_ERROR'
      | 'PROVIDER_TIMEOUT'
      | 'PROVIDER_RATE_LIMIT'
      | 'PROVIDER_UNAVAILABLE' = 'PROVIDER_ERROR',
    statusCode = 502,
    details?: unknown
  ) {
    super(message, statusCode, code, details);
  }
}
