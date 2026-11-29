import type { Server as HttpServer } from 'http';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { env } from '../config/env';
import { ACCESS_COOKIE_NAME, verifyAccessToken } from '../middleware/auth';
import { logger } from '../utils/logger';

let ioInstance: SocketIOServer | null = null;

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  return cookieHeader.split(';').reduce<Record<string, string>>((acc, pair) => {
    const idx = pair.indexOf('=');
    if (idx > 0) {
      const key = pair.slice(0, idx).trim();
      const val = decodeURIComponent(pair.slice(idx + 1).trim());
      acc[key] = val;
    }
    return acc;
  }, {});
}

export function initSocketServer(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    },
    path: env.SOCKET_PATH,
  });

  io.use((socket: Socket, next) => {
    try {
      const cookies = parseCookies(socket.handshake.headers.cookie);
      const authToken =
        (socket.handshake.auth?.token as string | undefined) || cookies[ACCESS_COOKIE_NAME];

      if (!authToken) {
        return next(new Error('UNAUTHORIZED'));
      }
      const user = verifyAccessToken(authToken);
      socket.data.user = user;
      return next();
    } catch {
      return next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const userId = socket.data.user?.id as string | undefined;
    if (userId) {
      socket.join(`user:${userId}`);
    }
    logger.debug('Socket.IO client connected', { socketId: socket.id, userId });

    socket.emit('system:status', {
      phase: 'phase-2-paper-trading',
      tradingMode: 'PAPER',
      liveExecutionEnabled: false,
      realtimeFeedsActive: true,
      timestamp: new Date().toISOString(),
    });

    socket.on('disconnect', (reason) => {
      logger.debug('Socket.IO client disconnected', { socketId: socket.id, reason });
    });
  });

  ioInstance = io;
  return io;
}

export function emitToUser(userId: string, event: string, payload: unknown): void {
  if (!ioInstance) return;
  ioInstance.to(`user:${userId}`).emit(event, payload);
}
