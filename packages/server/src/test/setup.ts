import os from 'node:os';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret';
// Isolate DATA_DIR per Vitest worker to avoid parallel test files deleting each
// other's files when they all use recursive fs.rm on the shared temp directory.
const workerDir = path.join(
  os.tmpdir(),
  'azur-album-test',
  process.env.VITEST_WORKER_ID || '0',
);
process.env.DATA_DIR = workerDir;
process.env.DATABASE_PATH = path.join(workerDir, 'azur-test.db');
