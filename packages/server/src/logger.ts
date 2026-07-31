import pino from 'pino';
import { config } from './config.js';

/**
 * Create a shared pino logger.
 *
 * - Production: emit structured JSON logs (no pretty transport).
 * - Development: keep human-readable pino-pretty output.
 * - Test: disable output to keep test runs quiet.
 */
export function createLogger(): pino.Logger {
  const isProduction = process.env.NODE_ENV === 'production';
  const isTest = process.env.NODE_ENV === 'test';

  if (isTest) {
    return pino({ level: config.LOG_LEVEL, enabled: false });
  }

  return pino({
    level: config.LOG_LEVEL,
    transport: isProduction
      ? undefined
      : {
          target: 'pino-pretty',
          options: {
            colorize: true,
          },
        },
  });
}
