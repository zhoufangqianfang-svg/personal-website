import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { devApi } from './server/dev-api';

export default defineConfig({
  plugins: [react(), devApi()],
  server: {
    host: true,
    port: 5173,
    allowedHosts: ['localhost', '.trycloudflare.com'],
    watch: {
      usePolling: true,
      interval: 400,
      ignored: ['**/.env.local', '**/.*.tmp', '**/.*.tmpdir/**', '**/shots/**'],
    },
  },
});
