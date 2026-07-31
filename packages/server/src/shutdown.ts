import type { FastifyInstance } from 'fastify';
import { pool } from '@/db/index.js';
import { closeQueues } from '@/queues/index.js';

/**
 * Build the graceful shutdown handler for the API process.
 *
 * Closes Fastify (stops accepting new requests and drains in-flight ones),
 * then BullMQ queues / Redis, then the DB pool, before exiting.
 */
export function createShutdownHandler(
  app: FastifyInstance
): (signal: string) => Promise<void> {
  return async (signal: string): Promise<void> => {
    app.log.info({ signal }, 'shutting down API gracefully');

    try {
      await app.close();
      app.log.info('fastify server closed');
    } catch (err) {
      app.log.error(err);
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
