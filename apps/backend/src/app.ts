import crypto from 'crypto';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env';
import { apiRateLimiter } from './middleware/rateLimit';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { healthRouter } from './modules/health/health.routes';
import { authRouter } from './modules/auth/auth.routes';
import { settingsRouter } from './modules/settings/settings.routes';
import { aiRouter } from './modules/ai/ai.routes';
import { brokerRouter } from './modules/brokers/broker.routes';
import { auditRouter } from './modules/audit/audit.routes';
import { plansRouter } from './modules/plans/plans.routes';
import { paperRouter } from './modules/paper-trading/paper.routes';
import { riskRouter } from './modules/risk/risk.routes';
import { journalRouter } from './modules/journal/journal.routes';
import { adaptiveRouter } from './modules/adaptive/adaptive.routes';
import { analyticsRouter } from './modules/analytics/analytics.routes';
import { dnaRouter } from './modules/dna/dna.routes';
import { logger } from './utils/logger';

export function createApp(): express.Express {
  const app = express();

  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.use((req, _res, next) => {
    req.requestId = crypto.randomUUID();
    logger.debug('Incoming HTTP request', {
      method: req.method,
      path: req.originalUrl,
      requestId: req.requestId,
    });
    next();
  });

  app.use('/api/v1', apiRateLimiter);
  app.use('/api/v1/health', healthRouter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/settings', settingsRouter);
  app.use('/api/v1/ai', aiRouter);
  app.use('/api/v1/brokers', brokerRouter);
  app.use('/api/v1/audit-logs', auditRouter);
  app.use('/api/v1/trading-plans', plansRouter);
  app.use('/api/v1/paper', paperRouter);
  app.use('/api/v1/risk', riskRouter);
  app.use('/api/v1/journal', journalRouter);
  app.use('/api/v1/adaptive', adaptiveRouter);
  app.use('/api/v1/analytics', analyticsRouter);
  app.use('/api/v1/dna', dnaRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
