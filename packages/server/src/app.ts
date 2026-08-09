import fastify from 'fastify';
import cors from '@fastify/cors';
import cookiePlugin from '@fastify/cookie';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { FastifyRequest, FastifyReply } from 'fastify';
import { verifyJwt, requireAuth } from './middleware/auth.js';
import { tusServer, UPLOADS_DIR } from './services/tus-service.js';
import healthRoutes from './routes/health.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import albumRoutes from './routes/albums.js';
import assetRoutes from './routes/assets.js';
import tagRoutes from './routes/tags.js';
import keyframeRoutes from './routes/keyframes.js';
import statsRoutes from './routes/stats.js';
import adminRoutes from './routes/admin.js';
import searchRoutes from './routes/search.js';
import coverTemplateRoutes from './routes/cover-templates.js';
import fs from 'node:fs/promises';
import { createLogger } from './logger.js';
import { createNotFoundHandler, registerSpaStatic } from './spa-static.js';

export async function buildApp(): Promise<ReturnType<typeof fastify>> {
  const isTest = process.env.NODE_ENV === 'test';

  const app = fastify(isTest ? { logger: false } : { loggerInstance: createLogger() });

  await app.register(cors, { origin: true, credentials: true });
  await app.register(cookiePlugin);
  await app.register(swagger, {
    openapi: {
      info: {
        title: 'Azur Album API',
        description: 'API documentation for Azur Album self-hosted media album.',
        version: '0.1.0',
      },
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
          },
        },
      },
    },
  });

  await app.register(swaggerUi, {
    routePrefix: '/docs',
    uiConfig: {
      docExpansion: 'list',
      deepLinking: true,
    },
  });

  app.addHook('onRequest', verifyJwt);

  await app.register(healthRoutes);
  await app.register(authRoutes, { prefix: '/api/auth' });
  await app.register(userRoutes, { prefix: '/api/users' });
  await app.register(albumRoutes, { prefix: '/api/albums' });
  await app.register(assetRoutes, { prefix: '/api/assets' });
  await app.register(tagRoutes, { prefix: '/api/tags' });
  await app.register(keyframeRoutes, { prefix: '/api' });
  await app.register(statsRoutes, { prefix: '/api' });
  await app.register(searchRoutes, { prefix: '/api/search' });
  await app.register(adminRoutes, { prefix: '/api/admin' });
  await app.register(coverTemplateRoutes, { prefix: '/api/cover-templates' });

  // Ensure tus upload temp directory exists (skip in tests to avoid touching
  // the real filesystem when config.DATA_DIR may not be isolated yet).
  if (!isTest) {
    await fs.mkdir(UPLOADS_DIR, { recursive: true });
  }

  // Disable Fastify body parsing for tus binary PATCH requests so the raw stream reaches @tus/server
  app.addContentTypeParser(
    'application/offset+octet-stream',
    (_request, _payload, done) => {
      done(null, null);
    }
  );

  async function requireTusAuth(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> {
    // Allow browser CORS preflight requests to reach the tus server unauthenticated
    if (request.method === 'OPTIONS') {
      return;
    }
    return requireAuth(request, reply);
  }

  app.route({
    method: ['POST', 'PATCH', 'HEAD', 'DELETE', 'OPTIONS'],
    url: '/files/*',
    onRequest: [requireTusAuth],
    handler: async (request, reply) => {
      // Pass the authenticated user to the raw request for tus callbacks
      (request.raw as typeof request.raw & { user?: typeof request.user }).user = request.user;
      reply.hijack();
      await tusServer.handle(request.raw, reply.raw);
    },
  });

  const { webDist } = await registerSpaStatic(app);

  app.setNotFoundHandler(createNotFoundHandler(webDist));

  app.setErrorHandler((error, _request, reply) => {
    app.log.error(error);

    const err = error as Error & { statusCode?: number; code?: string };
    const statusCode = err.statusCode ?? 500;
    const isValidationError = statusCode === 400;
    const isProduction = process.env.NODE_ENV === 'production';

    let code: string;
    let message: string;

    if (isValidationError) {
      code = err.code || 'VALIDATION_ERROR';
      message = err.message || 'Bad request';
    } else if (statusCode >= 500) {
      code = 'INTERNAL_SERVER_ERROR';
      message = isProduction ? 'Internal server error' : (err.message || 'Internal server error');
    } else {
      code = err.code || 'UNKNOWN_ERROR';
      message = err.message || 'An error occurred';
    }

    reply.status(statusCode).send({
      success: false,
      error: { code, message },
    });
  });

  return app;
}
