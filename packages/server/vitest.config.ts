import { defineConfig } from 'vitest/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['./src/test/setup.ts'],
    env: {
      NODE_ENV: 'test',
      JWT_SECRET: 'test-secret',
      DATA_DIR: '/tmp/azur-album-test',
      DATABASE_PATH: '/tmp/azur-album-test/azur-test.db',
    },
  },
});
