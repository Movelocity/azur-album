import { readFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import type { FastifyPluginAsync } from 'fastify';
import { sqliteClient } from '@/db/index.js';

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

function checkDatabase(): boolean {
  try {
    sqliteClient.prepare('SELECT 1').get();
    return true;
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
      description: 'Readiness check verifying database connection',
      response: {
        200: {
          type: 'object',
          properties: {
            ready: { type: 'boolean' },
            checks: {
              type: 'object',
              properties: {
                database: { type: 'boolean' },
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
              },
            },
          },
        },
      },
    },
  }, async (_request, reply) => {
    const database = checkDatabase();
    const ready = database;
    const statusCode = ready ? 200 : 503;
    return reply.status(statusCode).send({ ready, checks: { database } });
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
