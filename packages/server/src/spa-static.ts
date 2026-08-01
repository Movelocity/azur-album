import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import fastifyStatic from '@fastify/static';
import { config } from '@/config.js';

const SERVER_DIST_DIR = path.dirname(fileURLToPath(import.meta.url));

const BACKEND_PREFIXES = ['/api', '/files', '/docs', '/health'];

export function isBackendRoute(url: string): boolean {
  const pathname = url.split('?')[0] ?? url;
  return BACKEND_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

/**
 * Resolve the Vite web build output directory.
 * Returns null when the SPA bundle is unavailable (e.g. tests or API-only dev).
 */
export function resolveWebDist(): string | null {
  const candidates = [
    config.WEB_DIST,
    path.resolve(SERVER_DIST_DIR, '../../web/dist'),
    path.resolve(process.cwd(), 'packages/web/dist'),
  ].filter((value): value is string => Boolean(value));

  for (const candidate of candidates) {
    const indexPath = path.join(candidate, 'index.html');
    if (fs.existsSync(indexPath)) {
      return candidate;
    }
  }

  return null;
}

export interface SpaStaticContext {
  webDist: string | null;
}

export async function registerSpaStatic(
  app: FastifyInstance<any, any, any, any>,
  webDistOverride?: string | null
): Promise<SpaStaticContext> {
  const webDist = webDistOverride === undefined ? resolveWebDist() : webDistOverride;

  if (!webDist) {
    app.log.info('web dist not found; SPA static hosting disabled');
    return { webDist: null };
  }

  await app.register(fastifyStatic, {
    root: webDist,
    prefix: '/',
    wildcard: false,
  });

  app.log.info({ webDist }, 'serving SPA static assets');

  return { webDist };
}

export function createNotFoundHandler(webDist: string | null) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (
      webDist &&
      request.method === 'GET' &&
      !isBackendRoute(request.url)
    ) {
      return reply.sendFile('index.html', webDist);
    }

    reply.status(404).send({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Resource not found' },
    });
  };
}
