import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const apiTarget = process.env.API_URL ?? 'http://localhost:3001';

export default defineConfig({
  plugins: [react()],
  server: {
    host: true, // reachable from a phone on the same Wi-Fi
    port: 5173,
    proxy: { '/api': { target: apiTarget, changeOrigin: true } },
  },
  preview: { host: true, port: 4173, proxy: { '/api': { target: apiTarget, changeOrigin: true } } },
  build: { sourcemap: false, chunkSizeWarningLimit: 700 },
});
