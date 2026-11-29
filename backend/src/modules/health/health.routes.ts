import { Router } from 'express';
import { checkDatabaseHealth } from '../../db/pool';
import type { ApiResponse, HealthStatus } from '../../shared';

export const healthRouter = Router();

healthRouter.get('/', async (_req, res) => {
  const db = await checkDatabaseHealth();
  const status: HealthStatus = {
    status: db.connected ? 'ok' : 'degraded',
    service: 'ptrm-backend',
    phase: 'phase-1-foundation',
    tradingMode: 'PAPER',
    liveExecutionEnabled: false,
    aiExecutionEnabled: false,
    database: db,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  };

  const payload: ApiResponse<HealthStatus> = {
    success: true,
    data: status,
    timestamp: status.timestamp,
  };

  res.status(db.connected ? 200 : 200).json(payload);
});
