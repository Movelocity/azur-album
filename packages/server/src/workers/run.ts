import { startWorkers } from './bootstrap.js';

const workers = startWorkers();

async function gracefulShutdown(signal: string): Promise<void> {
  const logger = (await import('@/logger.js')).createLogger();
  logger.info({ signal }, 'shutting down workers gracefully');
  await workers.close();
  process.exit(0);
}

process.on('SIGTERM', () => void gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => void gracefulShutdown('SIGINT'));
