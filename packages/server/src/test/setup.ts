import os from 'node:os';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgres://localhost:5432/azur_album_test';
process.env.REDIS_URL = 'redis://localhost:6379/0';
process.env.JWT_SECRET = 'test-jwt-secret';
// Isolate DATA_DIR per Vitest worker to avoid parallel test files deleting each
// other's files when they all use recursive fs.rm on the shared temp directory.
process.env.DATA_DIR = path.join(
  os.tmpdir(),
  'azur-album-test',
  process.env.VITEST_WORKER_ID || '0',
);
