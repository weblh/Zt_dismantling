import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const appMode = env.VITE_APP_MODE || (mode.includes('bargain') ? 'bargain' : 'admin');
  const isBargain = appMode === 'bargain';
  const outDir = isBargain ? 'dist-bargain' : mode === 'admin' ? 'dist-admin' : 'dist';

  return {
    base: env.VITE_BASE || '/',
    plugins: [react()],
    define: {
      global: 'globalThis',
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
        '@app': path.resolve(__dirname, 'app'),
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
            // 议价实例 context-path=/bargain
            '/bargain': {
              target: 'http://localhost:8085',
              changeOrigin: true,
              ws: true,
            },
          }
        : {
            '/api': {
              target: 'http://localhost:8084',
              changeOrigin: true,
              // 与前端 jdy 全量同步 timeout(600s) 对齐，避免本地代理先断
              timeout: 600_000,
              proxyTimeout: 600_000,
            },
            '/ws': {
              target: 'http://localhost:8084',
              changeOrigin: true,
              ws: true,
            },
            '/images': {
              target: 'http://localhost:8084',
              changeOrigin: true,
            },
          },
    },
  };
});
