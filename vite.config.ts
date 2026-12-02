import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5183,
    host: true,
    proxy: {
      '/api': 'http://localhost:4177',
    },
  },
  preview: {
    port: 4173,
    host: true,
    proxy: {
      '/api': 'http://localhost:4177',
    },
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
  },
  worker: {
    format: 'es',
  },
});
