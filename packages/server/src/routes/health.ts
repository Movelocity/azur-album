import { readFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import type { FastifyPluginAsync } from 'fastify';
import { sql } from 'drizzle-orm';
import { db } from '@/db/index.js';
import { redisConnection } from '@/queues/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

interface VersionInfo {
  version: string;
  name: string;
}

let versionCache: VersionInfo | null = null;

async function getVersion(): Promise<VersionInfo> {
  if (versionCache) {
    return versionCache;
  }

  const pkgPath = path.resolve(__dirname, '../../package.json');
  const pkg = JSON.parse(await readFile(pkgPath, 'utf-8')) as {
    version: string;
    name: string;
  };
  versionCache = { version: pkg.version, name: pkg.name };
  return versionCache;
}

async function checkDatabase(): Promise<boolean> {
  try {
    await db.execute(sql`SELECT 1`);
    return true;
  } catch {
    return false;
  }
}

async function checkRedis(): Promise<boolean> {
  try {
    const pong = await redisConnection.ping();
    return pong === 'PONG';
  } catch {
    return false;
  }
}

const healthRoutes: FastifyPluginAsync = async (fastify): Promise<void> => {
  fastify.get('/health', {
    schema: {
      tags: ['Health'],
      description: 'Basic liveness check',
      response: {
        200: {
          type: 'object',
          properties: {
            status: { type: 'string' },
          },
        },
      },
    },
  }, async (_request, reply) => {
    return reply.send({ status: 'ok' });
  });

  fastify.get('/health/ready', {
    schema: {
      tags: ['Health'],
      description: 'Readiness check verifying database and Redis connections',
      response: {
        200: {
          type: 'object',
          properties: {
            ready: { type: 'boolean' },
            checks: {
              type: 'object',
              properties: {
                database: { type: 'boolean' },
                redis: { type: 'boolean' },
              },
            },
          },
        },
        503: {
          type: 'object',
          properties: {
            ready: { type: 'boolean' },
            checks: {
              type: 'object',
              properties: {
                database: { type: 'boolean' },
                redis: { type: 'boolean' },
              },
            },
          },
        },
      },
    },
  }, async (_request, reply) => {
    const [database, redis] = await Promise.all([checkDatabase(), checkRedis()]);
    const ready = database && redis;
    const statusCode = ready ? 200 : 503;
    return reply.status(statusCode).send({ ready, checks: { database, redis } });
  });

  fastify.get('/health/version', {
    schema: {
      tags: ['Health'],
      description: 'Application version information',
      response: {
        200: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            version: { type: 'string' },
          },
        },
      },
    },
  }, async (_request, reply) => {
    const info = await getVersion();
    return reply.send(info);
  });
};

export default healthRoutes;
