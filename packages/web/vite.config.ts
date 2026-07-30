import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 9131,
    proxy: {
      '/api': {
        target: 'http://localhost:9130',
        changeOrigin: true,
      },
      '/files': {
        target: 'http://localhost:9130',
        changeOrigin: true,
      },
    },
  },
  resolve: {
    alias: {
      '@': '/src',
    },
  },
});
