const rawBaseUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api';
const normalizedBaseUrl = rawBaseUrl.replace(/\/+$/, '') || '/api';

const rawSocketPath =
  (import.meta.env.VITE_SOCKET_PATH as string | undefined) ?? '/api/socket.io';
const normalizedSocketPath = rawSocketPath.startsWith('/') ? rawSocketPath : `/${rawSocketPath}`;

export const API_CONFIG = {
  baseUrl: normalizedBaseUrl,
  socketPath: normalizedSocketPath,
} as const;
