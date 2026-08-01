/**
 * @deprecated Use server.ts (start:server) for production.
 * Kept for backward compatibility; runs API only without embedded worker.
 */
import { buildApp } from './app.js';
import { config } from './config.js';
import { createShutdownHandler } from './shutdown.js';

async function start(): Promise<void> {
  const app = await buildApp();
  const shutdown = createShutdownHandler(app);

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));

  try {
    await app.listen({ port: config.PORT, host: '0.0.0.0' });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

if (process.env.NODE_ENV !== 'test') {
  void start();
}
