import { io, type Socket } from 'socket.io-client';
import { API_CONFIG } from '../config/api';

let socketInstance: Socket | null = null;

export function getRealtimeSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io('/', {
      path: API_CONFIG.socketPath,
      withCredentials: true,
      autoConnect: false,
      transports: ['websocket', 'polling'],
    });
  }
  return socketInstance;
}

export function disconnectRealtimeSocket(): void {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}
