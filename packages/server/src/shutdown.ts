import type { FastifyInstance } from 'fastify';
import { pool } from '@/db/index.js';
import { closeQueues } from '@/queues/index.js';

export interface ShutdownOptions {
  /** Stop the embedded worker child process before closing queues. */
  stopWorker?: () => Promise<void>;
}

/**
 * Build the graceful shutdown handler for the server process.
 *
 * Closes Fastify (stops accepting new requests and drains in-flight ones),
 * optionally stops the worker child process, then BullMQ queues / Redis,
 * then the DB pool, before exiting.
 */
export function createShutdownHandler(
  app: FastifyInstance,
  options: ShutdownOptions = {}
): (signal: string) => Promise<void> {
  return async (signal: string): Promise<void> => {
    app.log.info({ signal }, 'shutting down server gracefully');

    try {
      await app.close();
      app.log.info('fastify server closed');
    } catch (err) {
      app.log.error(err);
    }

    if (options.stopWorker) {
      try {
        await options.stopWorker();
        app.log.info('worker child process stopped');
      } catch (err) {
        app.log.error(err);
      }
    }

    try {
      await closeQueues();
      app.log.info('queues and redis closed');
    } catch (err) {
      app.log.error(err);
    }

    try {
      await pool.end();
      app.log.info('database pool closed');
    } catch (err) {
      app.log.error(err);
    }

    process.exit(0);
  };
}
