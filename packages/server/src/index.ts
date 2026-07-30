import fastify from 'fastify';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { config } from './config.js';
import { verifyJwt } from './middleware/auth.js';
import healthRoutes from './routes/health.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import albumRoutes from './routes/albums.js';
import assetRoutes from './routes/assets.js';
import tagRoutes from './routes/tags.js';
import keyframeRoutes from './routes/keyframes.js';
import statsRoutes from './routes/stats.js';
import adminRoutes from './routes/admin.js';

const app = fastify({
  logger: {
    level: 'info',
    transport: {
      target: 'pino-pretty',
      options: {
        colorize: true,
      },
    },
  },
});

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
await app.register(adminRoutes, { prefix: '/api/admin' });

async function start(): Promise<void> {
  try {
    await app.listen({ port: config.PORT, host: '0.0.0.0' });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

void start();
