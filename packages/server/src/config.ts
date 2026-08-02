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

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  PORT: z.string().default('3000').transform(Number),
  JWT_SECRET: z.string().min(1),
  DATA_DIR: z
    .string()
    .min(1)
    .transform((value) =>
      path.isAbsolute(value) ? value : path.resolve(PROJECT_ROOT, value)
    ),
  MEDIA_TIMEOUT_MS: z.string().default('60000').transform(Number),
  AZUR_API_KEY: z.string().min(1).optional(),
  LOG_LEVEL: z
    .enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent'])
    .default('info'),
  SCAN_CLEANUP_EMPTY_ALBUMS: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),
  WEB_DIST: z.string().min(1).optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.format());
  process.exit(1);
}

export const config = parsed.data;
