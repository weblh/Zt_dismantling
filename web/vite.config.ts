import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const appMode = env.VITE_APP_MODE || (mode.includes('bargain') ? 'bargain' : 'admin');
  const isBargain = appMode === 'bargain';
  const outDir = isBargain ? 'dist-bargain' : mode === 'admin' ? 'dist-admin' : 'dist';

  return {
    plugins: [react()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
      },
    },
    build: {
      outDir,
      emptyOutDir: true,
    },
    server: {
      port: isBargain ? 5175 : 5173,
      host: '0.0.0.0',
      proxy: isBargain
        ? {
            '/bargain': {
              target: 'http://localhost:8085',
              changeOrigin: true,
            },
          }
        : {
            '/api': {
              target: 'http://localhost:8084',
              changeOrigin: true,
            },
          },
    },
  };
});
