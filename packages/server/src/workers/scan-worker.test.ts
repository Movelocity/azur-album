import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

const mockDb = vi.hoisted(() => ({
  select: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
}));

vi.mock('@/db/index.js', () => ({
  db: mockDb,
  users: {},
  assets: {},
  albums: {},
}));

vi.mock('@/config.js', () => ({
  config: { DATA_DIR: '' },
}));

vi.mock('@/services/album-service.js', () => ({
  findOrCreateAlbumPathWithMeta: vi.fn(() => Promise.resolve({ id: 'album-1', created: true })),
}));

vi.mock('@/services/asset-service.js', () => ({
  computeChecksum: vi.fn(async (filePath: string) => {
    const content = await fs.readFile(filePath);
    return crypto.createHash('sha256').update(content).digest('hex');
  }),
  getMimeType: vi.fn(() => 'image/jpeg'),
  extractMetadata: vi.fn(() => Promise.resolve({})),
  thumbnailCachePath: vi.fn(),
  keyframeCacheDir: vi.fn(),
  dispatchAssetProcessingJobs: vi.fn(),
}));

const getScanCleanupEmptyAlbums = vi.hoisted(() => vi.fn(() => Promise.resolve(false)));

vi.mock('@/services/settings-service.js', () => ({
  getScanCleanupEmptyAlbums,
}));

import { config } from '@/config.js';
import { processScanJob } from './scan-worker.js';

function createQueryBuilder(finalValue: unknown) {
  const builder: any = {
    from: vi.fn(() => builder),
    where: vi.fn(() => builder),
    limit: vi.fn(() => Promise.resolve(finalValue)),
    set: vi.fn(() => builder),
    values: vi.fn(() => builder),
    returning: vi.fn(() => Promise.resolve(finalValue)),
    then: (onfulfilled: any) => Promise.resolve(finalValue).then(onfulfilled),
  };
  return builder;
}

describe('scan worker', () => {
  let tempDir: string;
  const userId = '11111111-1111-1111-1111-111111111111';
  const username = 'alice';

  beforeEach(async () => {
    vi.clearAllMocks();
    getScanCleanupEmptyAlbums.mockResolvedValue(false);
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'azur-scan-test-'));
    config.DATA_DIR = tempDir;
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('detects added/updated/removed/skipped files and returns stats', async () => {
    const userRoot = path.join(tempDir, 'users', username);
    await fs.mkdir(userRoot, { recursive: true });

    // a.jpg: new file on disk
    const aPath = path.join(userRoot, 'a.jpg');
    await fs.writeFile(aPath, 'A');

    // b.jpg: unchanged file
    const bPath = path.join(userRoot, 'b.jpg');
    await fs.writeFile(bPath, 'B');
    const bStat = await fs.stat(bPath);
    const bChecksum = crypto.createHash('sha256').update('B').digest('hex');

    // c.jpg: changed file (size/checksum mismatch)
    const cPath = path.join(userRoot, 'c.jpg');
    await fs.writeFile(cPath, 'C-new');

    const existingAssets = [
      {
        id: 'asset-b',
        relativePath: 'b.jpg',
        fileSize: bStat.size,
        fileMtime: bStat.mtime,
        checksum: bChecksum,
        mimeType: 'image/jpeg',
        albumId: 'album-1',
        status: 'ready',
      },
      {
        id: 'asset-c',
        relativePath: 'c.jpg',
        fileSize: 1,
        fileMtime: new Date(0),
        checksum: 'old-checksum',
        mimeType: 'image/jpeg',
        albumId: 'album-1',
        status: 'ready',
      },
      {
        id: 'asset-d',
        relativePath: 'd.jpg',
        fileSize: 1,
        fileMtime: new Date(0),
        checksum: 'old-checksum',
        mimeType: 'image/jpeg',
        albumId: 'album-1',
        status: 'ready',
      },
    ];

    mockDb.select
      .mockReturnValueOnce(createQueryBuilder([{ id: userId, username }])) // user lookup
      .mockReturnValueOnce(createQueryBuilder(existingAssets)); // existing assets

    mockDb.insert.mockReturnValueOnce(
      createQueryBuilder([
        {
          id: 'asset-a',
          ownerId: userId,
          albumId: 'album-1',
          filename: 'a.jpg',
          relativePath: 'a.jpg',
          mimeType: 'image/jpeg',
          status: 'pending',
        },
      ])
    );

    mockDb.update
      .mockReturnValueOnce(createQueryBuilder(undefined)) // update changed asset c
      .mockReturnValueOnce(createQueryBuilder(undefined)); // mark d orphaned

    mockDb.select.mockReturnValueOnce(
      createQueryBuilder([
        {
          id: 'asset-c',
          ownerId: userId,
          albumId: 'album-1',
          filename: 'c.jpg',
          relativePath: 'c.jpg',
          mimeType: 'image/jpeg',
          status: 'pending',
        },
      ])
    );

    const result = await processScanJob({ type: 'scan', userId });

    expect(result).toEqual({
      scannedUsers: 1,
      stats: { added: 1, updated: 1, removed: 1, skipped: 1 },
    });
  });

  it('cleans up empty albums created during the scan when enabled', async () => {
    getScanCleanupEmptyAlbums.mockResolvedValue(true);

    const userRoot = path.join(tempDir, 'users', username);
    await fs.mkdir(userRoot, { recursive: true });

    const filePath = path.join(userRoot, 'new.jpg');
    await fs.writeFile(filePath, 'data');

    mockDb.select
      .mockReturnValueOnce(createQueryBuilder([{ id: userId, username }])) // user lookup
      .mockReturnValueOnce(createQueryBuilder([])) // existing assets
      .mockReturnValueOnce(createQueryBuilder([])) // no assets in album
      .mockReturnValueOnce(createQueryBuilder([])) // no child albums
      .mockReturnValueOnce(createQueryBuilder([{ id: 'album-1', relativePath: 'scanned-album' }])); // album to delete

    mockDb.insert.mockReturnValueOnce(
      createQueryBuilder([
        {
          id: 'asset-new',
          ownerId: userId,
          albumId: 'album-1',
          filename: 'new.jpg',
          relativePath: 'new.jpg',
          mimeType: 'image/jpeg',
          status: 'pending',
        },
      ])
    );

    mockDb.delete.mockReturnValueOnce(createQueryBuilder(undefined));

    const result = await processScanJob({ type: 'scan', userId });

    expect(result).toEqual({
      scannedUsers: 1,
      stats: { added: 1, updated: 0, removed: 0, skipped: 0 },
    });
    expect(mockDb.delete).toHaveBeenCalled();
  });
});
