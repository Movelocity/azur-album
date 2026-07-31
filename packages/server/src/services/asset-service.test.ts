import { describe, it, expect, vi, beforeEach } from 'vitest';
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
  albums: {},
  assets: {},
  users: {},
  tags: {},
  assetTags: {},
  keyframeCaches: {},
}));

vi.mock('@/config.js', () => ({
  config: { DATA_DIR: '' },
}));

vi.mock('@/queues/index.js', () => ({
  scanQueue: { add: vi.fn() },
  thumbnailQueue: { add: vi.fn() },
  keyframeQueue: { add: vi.fn() },
  redisConnection: {},
  closeQueues: vi.fn(),
}));

import { config } from '@/config.js';
import type { assets, albums } from '@/db/schema.js';
import { moveAsset } from './asset-service.js';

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

function makeAsset(
  overrides: Partial<typeof assets.$inferSelect> = {}
): typeof assets.$inferSelect {
  return {
    id: 'asset-1',
    ownerId: 'owner-1',
    albumId: 'album-1',
    filename: 'photo.jpg',
    relativePath: 'old-album/photo.jpg',
    fileSize: 1234,
    mimeType: 'image/jpeg',
    checksum: 'abc',
    fileMtime: new Date(),
    metadata: {},
    status: 'ready',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  } as typeof assets.$inferSelect;
}

function makeAlbum(
  overrides: Partial<typeof albums.$inferSelect> = {}
): typeof albums.$inferSelect {
  return {
    id: 'album-2',
    ownerId: 'owner-1',
    parentId: null,
    name: 'new-album',
    relativePath: 'new-album',
    coverAssetId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  } as typeof albums.$inferSelect;
}

describe('moveAsset atomicity', () => {
  let tempDir: string;
  const username = 'alice';

  beforeEach(async () => {
    vi.clearAllMocks();
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'azur-album-test-'));
    config.DATA_DIR = tempDir;
  });

  it('does not move the file when the DB transaction fails', async () => {
    const oldPath = path.join(tempDir, 'users', username, 'old-album', 'photo.jpg');
    const newPath = path.join(tempDir, 'users', username, 'new-album', 'photo.jpg');
    await fs.mkdir(path.dirname(oldPath), { recursive: true });
    await fs.writeFile(oldPath, 'data');

    mockDb.select
      .mockReturnValueOnce(createQueryBuilder([{ username }]))
      .mockReturnValueOnce(createQueryBuilder([]));

    mockDb.transaction.mockRejectedValue(new Error('Simulated DB failure'));

    await expect(
      moveAsset(makeAsset(), makeAlbum())
    ).rejects.toThrow('Simulated DB failure');

    // Filesystem must remain untouched because the transaction never committed.
    await expect(fs.access(oldPath)).resolves.toBeUndefined();
    await expect(fs.access(newPath)).rejects.toThrow();
  });

  it('moves the file after the DB transaction commits', async () => {
    const oldPath = path.join(tempDir, 'users', username, 'old-album', 'photo.jpg');
    const newPath = path.join(tempDir, 'users', username, 'new-album', 'photo.jpg');
    await fs.mkdir(path.dirname(oldPath), { recursive: true });
    await fs.writeFile(oldPath, 'data');

    const updatedAsset = makeAsset({
      albumId: 'album-2',
      relativePath: 'new-album/photo.jpg',
    });

    mockDb.select
      .mockReturnValueOnce(createQueryBuilder([{ username }]))
      .mockReturnValueOnce(createQueryBuilder([]));

    mockDb.transaction.mockImplementation(async (callback) => {
      const tx = {
        select: vi.fn(() => createQueryBuilder([])),
        update: vi.fn(() =>
          createQueryBuilder([updatedAsset])
        ),
        insert: vi.fn(() => createQueryBuilder([])),
        delete: vi.fn(() => createQueryBuilder(undefined)),
      };
      return await callback(tx);
    });

    const result = await moveAsset(makeAsset(), makeAlbum());

    expect(result.relativePath).toBe('new-album/photo.jpg');
    await expect(fs.access(oldPath)).rejects.toThrow();
    await expect(fs.access(newPath)).resolves.toBeUndefined();
  });
});
