import http from 'http';
import { env } from './config/env';
import { createApp } from './app';
import { initSocketServer } from './realtime/socket';
import { closePool, checkDatabaseHealth } from './db/pool';
import { logger } from './utils/logger';

async function bootstrap(): Promise<void> {
  const app = createApp();
  const server = http.createServer(app);
  const io = initSocketServer(server);

  const dbStatus = await checkDatabaseHealth();
  if (!dbStatus.connected) {
    logger.warn('Starting API server in degraded DB state — MySQL is not currently reachable', {
      error: dbStatus.error,
    });
  } else {
    logger.info('MySQL connection verified', { latencyMs: dbStatus.latencyMs });
  }

  server.listen(env.PORT, env.HOST, () => {
    logger.info(`PTRM backend listening on http://${env.HOST}:${env.PORT}`, {
      env: env.NODE_ENV,
      tradingMode: env.TRADING_MODE,
    });
  });

  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal}, shutting down gracefully...`);
    io.close();
    server.close(async () => {
      await closePool();
      logger.info('PTRM backend shutdown complete.');
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.error('Failed to bootstrap PTRM backend', { error: (err as Error).message });
  process.exit(1);
});
