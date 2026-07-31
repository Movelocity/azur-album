import { describe, it, expect, afterEach, vi } from 'vitest';

describe('config LOG_LEVEL', () => {
  const originalLevel = process.env.LOG_LEVEL;

  afterEach(() => {
    process.env.LOG_LEVEL = originalLevel;
  });

  it('defaults to info when LOG_LEVEL is not set', async () => {
    delete process.env.LOG_LEVEL;
    vi.resetModules();

    const { config } = await import('@/config.js');

    expect(config.LOG_LEVEL).toBe('info');
  });

  it('parses a valid custom LOG_LEVEL', async () => {
    process.env.LOG_LEVEL = 'debug';
    vi.resetModules();

    const { config } = await import('@/config.js');

    expect(config.LOG_LEVEL).toBe('debug');
  });
});
