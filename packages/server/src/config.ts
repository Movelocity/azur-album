import dotenv from 'dotenv';
import { z } from 'zod';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);

const envPaths = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(PROJECT_ROOT, '.env'),
];

for (const envPath of envPaths) {
  dotenv.config({ path: envPath });
}

function resolveProjectPath(value: string): string {
  return path.isAbsolute(value) ? value : path.resolve(PROJECT_ROOT, value);
}

const envSchema = z.object({
  /** Optional override; defaults to `{DATA_DIR}/azur.db`. */
  DATABASE_PATH: z.string().min(1).optional(),
  /** Listen port; Docker / .env.example use 9130. */
  PORT: z.string().default('9130').transform(Number),
  JWT_SECRET: z.string().min(1),
  /** Storage root; relative paths resolve from project root. */
  DATA_DIR: z.string().min(1).default('./data'),
  MEDIA_TIMEOUT_MS: z.string().default('60000').transform(Number),
  AZUR_API_KEY: z.string().min(1).optional(),
  LOG_LEVEL: z
    .enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent'])
    .default('info'),
  WEB_DIST: z.string().min(1).optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.format());
  process.exit(1);
}

const dataDir = resolveProjectPath(parsed.data.DATA_DIR);
const databasePath = parsed.data.DATABASE_PATH
  ? resolveProjectPath(parsed.data.DATABASE_PATH)
  : path.join(dataDir, 'azur.db');

export const config = {
  ...parsed.data,
  DATA_DIR: dataDir,
  DATABASE_PATH: databasePath,
};
