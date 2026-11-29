import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, '');
  const devProxyTarget = env.VITE_DEV_PROXY_TARGET || 'http://127.0.0.1:4000';

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@ptrm/shared': path.resolve(__dirname, 'src/shared/index.ts'),
      },
    },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: devProxyTarget,
          changeOrigin: true,
          ws: true,
        },
      },
    },
  };
});
