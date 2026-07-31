import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('pino', () => ({
  default: vi.fn(() => ({ level: 'info' })),
}));

describe('createLogger', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    vi.clearAllMocks();
  });

  it('emits JSON logs in production without pino-pretty transport', async () => {
    process.env.NODE_ENV = 'production';
    vi.resetModules();

    const pino = (await import('pino')).default;
    const { createLogger } = await import('@/logger.js');

    createLogger();

    expect(pino).toHaveBeenCalledWith(
      expect.objectContaining({
        level: 'info',
        transport: undefined,
      })
    );
  });

  it('keeps human-readable pino-pretty output in development', async () => {
    process.env.NODE_ENV = 'development';
    vi.resetModules();

    const pino = (await import('pino')).default;
    const { createLogger } = await import('@/logger.js');

    createLogger();

    expect(pino).toHaveBeenCalledWith(
      expect.objectContaining({
        level: 'info',
        transport: expect.objectContaining({
          target: 'pino-pretty',
          options: expect.objectContaining({ colorize: true }),
        }),
      })
    );
  });

  it('disables output in test environment', async () => {
    process.env.NODE_ENV = 'test';
    vi.resetModules();

    const pino = (await import('pino')).default;
    const { createLogger } = await import('@/logger.js');

    createLogger();

    expect(pino).toHaveBeenCalledWith(
      expect.objectContaining({
        level: 'info',
        enabled: false,
      })
    );
  });
});
