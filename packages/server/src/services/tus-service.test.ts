import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';

const mockDb = vi.hoisted(() => ({
  select: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock('@/db/index.js', () => ({
  db: mockDb,
  users: {},
  assets: {},
}));

vi.mock('@/config.js', () => ({
  config: { DATA_DIR: '' },
}));

vi.mock('@/services/asset-service.js', () => ({
  createAssetFromUpload: vi.fn(),
}));

vi.mock('@/services/album-service.js', () => ({
  buildAlbumPath: vi.fn(),
  PathValidationError: class PathValidationError extends Error {
    constructor(message: string) {
      super(message);
      this.name = 'PathValidationError';
    }
  },
}));

import { config } from '@/config.js';
import {
  sanitizeFilename,
  resolveUniqueFilename,
  checkStorageQuota,
  QuotaExceededError,
} from './tus-service.js';

describe('sanitizeFilename', () => {
  it('replaces path separators with underscores', () => {
    expect(sanitizeFilename('foo/bar\\baz.jpg')).toBe('foo_bar_baz.jpg');
  });

  it('removes null bytes and control characters', () => {
    expect(sanitizeFilename('hello\x00world\x01\x1F.txt')).toBe(
      'helloworld.txt'
    );
    expect(sanitizeFilename('test\x7F.png')).toBe('test.png');
  });

  it('trims whitespace and strips leading dots', () => {
    expect(sanitizeFilename('  .hidden  ')).toBe('hidden');
  });

  it('defaults empty results to "untitled"', () => {
    expect(sanitizeFilename('')).toBe('untitled');
    expect(sanitizeFilename('   ')).toBe('untitled');
    expect(sanitizeFilename('...')).toBe('untitled');
  });

  it('truncates long filenames while preserving extension', () => {
    const long = 'a'.repeat(250) + '.png';
    const result = sanitizeFilename(long);
    expect(result.length).toBeLessThanOrEqual(200);
    expect(result.endsWith('.png')).toBe(true);
  });
});

describe('resolveUniqueFilename', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'azur-tus-test-'));
    config.DATA_DIR = tempDir;
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('keeps the original filename when there is no conflict', async () => {
    const target = path.join(tempDir, 'photo.jpg');
    const result = await resolveUniqueFilename(target, 'photo.jpg');
    expect(result.filename).toBe('photo.jpg');
    expect(result.targetFilePath).toBe(target);
  });

  it('appends (1), (2), etc. when the target file already exists', async () => {
    const target = path.join(tempDir, 'photo.jpg');
    await fs.writeFile(target, 'first');

    const second = await resolveUniqueFilename(target, 'photo.jpg');
    expect(second.filename).toBe('photo (1).jpg');
    expect(second.targetFilePath).toBe(path.join(tempDir, 'photo (1).jpg'));

    await fs.writeFile(second.targetFilePath, 'second');

    const third = await resolveUniqueFilename(target, 'photo.jpg');
    expect(third.filename).toBe('photo (2).jpg');
  });
});

describe('checkStorageQuota', () => {
  it('allows upload when quota is zero (unlimited)', () => {
    expect(() => checkStorageQuota(0, 100, 50)).not.toThrow();
  });

  it('allows upload when within quota', () => {
    expect(() => checkStorageQuota(1000, 500, 500)).not.toThrow();
  });

  it('throws QuotaExceededError when upload would exceed quota', () => {
    expect(() => checkStorageQuota(1000, 900, 200)).toThrow(QuotaExceededError);
    expect(() => checkStorageQuota(1000, 900, 200)).toThrow(
      /Storage quota exceeded/
    );
  });

  it('allows upload that exactly fills the quota', () => {
    expect(() => checkStorageQuota(1000, 900, 100)).not.toThrow();
  });
});
