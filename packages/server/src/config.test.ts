import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, afterEach, vi } from 'vitest';

const PROJECT_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);

describe('config DATA_DIR', () => {
  const originalDataDir = process.env.DATA_DIR;

  afterEach(() => {
    if (originalDataDir === undefined) {
      delete process.env.DATA_DIR;
    } else {
      process.env.DATA_DIR = originalDataDir;
    }
    vi.resetModules();
  });

  it('defaults DATA_DIR to ./data under project root when unset', async () => {
    delete process.env.DATA_DIR;
    vi.resetModules();

    const { config } = await import('@/config.js');

    expect(config.DATA_DIR).toBe(path.join(PROJECT_ROOT, 'data'));
  });

  it('resolves relative DATA_DIR from project root, not process.cwd()', async () => {
    process.env.DATA_DIR = './data';
    vi.resetModules();

    const { config } = await import('@/config.js');

    expect(config.DATA_DIR).toBe(path.join(PROJECT_ROOT, 'data'));
  });

  it('keeps absolute DATA_DIR unchanged', async () => {
    process.env.DATA_DIR = '/data';
    vi.resetModules();

    const { config } = await import('@/config.js');

    expect(config.DATA_DIR).toBe('/data');
  });
});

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
