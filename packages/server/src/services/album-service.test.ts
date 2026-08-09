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
}));

vi.mock('@/config.js', () => ({
  config: { DATA_DIR: '' },
}));

vi.mock('@/queues/index.js', () => ({
  scanQueue: { add: vi.fn() },
  thumbnailQueue: { add: vi.fn() },
  keyframeQueue: { add: vi.fn() },
  closeQueues: vi.fn(),
}));

import { config } from '@/config.js';
import { createAlbum, updateAlbum } from './album-service.js';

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

function makeAlbum(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'album-1',
    ownerId: 'owner-1',
    parentId: null,
    name: 'old-album',
    relativePath: 'old-album',
    coverAssetId: null,
    coverTemplateId: null,
    coverAssetIds: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe('updateAlbum atomicity', () => {
  let tempDir: string;
  const ownerId = 'owner-1';
  const albumId = 'album-1';
  const username = 'alice';

  beforeEach(async () => {
    vi.clearAllMocks();
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'azur-album-test-'));
    config.DATA_DIR = tempDir;
  });

  it('does not move the directory when the DB transaction fails', async () => {
    const oldDir = path.join(tempDir, 'users', username, 'old-album');
    const newDir = path.join(tempDir, 'users', username, 'new-album');
    await fs.mkdir(oldDir, { recursive: true });
    await fs.writeFile(path.join(oldDir, 'photo.jpg'), 'data');

    mockDb.select
      .mockReturnValueOnce(createQueryBuilder([{ username }]))
      .mockReturnValueOnce(createQueryBuilder([makeAlbum()]))
      .mockReturnValueOnce(createQueryBuilder([]));

    mockDb.transaction.mockRejectedValue(new Error('Simulated DB failure'));

    await expect(
      updateAlbum(ownerId, albumId, { name: 'new-album' })
    ).rejects.toThrow('Simulated DB failure');

    // Filesystem must remain untouched because the transaction never committed.
    await expect(fs.access(oldDir)).resolves.toBeUndefined();
    await expect(fs.access(path.join(oldDir, 'photo.jpg'))).resolves.toBeUndefined();
    await expect(fs.access(newDir)).rejects.toThrow();
  });

  it('moves the directory after the DB transaction commits', async () => {
    const oldDir = path.join(tempDir, 'users', username, 'old-album');
    const newDir = path.join(tempDir, 'users', username, 'new-album');
    await fs.mkdir(oldDir, { recursive: true });
    await fs.writeFile(path.join(oldDir, 'photo.jpg'), 'data');

    const updatedAlbum = makeAlbum({
      name: 'new-album',
      relativePath: 'new-album',
    });

    mockDb.select
      .mockReturnValueOnce(createQueryBuilder([{ username }]))
      .mockReturnValueOnce(createQueryBuilder([makeAlbum()]))
      .mockReturnValueOnce(createQueryBuilder([]));

    mockDb.transaction.mockImplementation(async (callback) => {
      const tx = {
        select: vi.fn()
          .mockReturnValueOnce(createQueryBuilder([makeAlbum()]))
          .mockReturnValueOnce(createQueryBuilder([])),
        update: vi.fn()
          .mockReturnValueOnce(createQueryBuilder([]))
          .mockReturnValueOnce(createQueryBuilder([updatedAlbum])),
        insert: vi.fn(() => createQueryBuilder([])),
        delete: vi.fn(() => createQueryBuilder(undefined)),
      };
      return await callback(tx);
    });

    const result = await updateAlbum(ownerId, albumId, { name: 'new-album' });

    expect(result).not.toBeNull();
    expect(result!.relativePath).toBe('new-album');
    await expect(fs.access(oldDir)).rejects.toThrow();
    await expect(fs.access(newDir)).resolves.toBeUndefined();
    await expect(fs.access(path.join(newDir, 'photo.jpg'))).resolves.toBeUndefined();
  });
});

describe('createAlbum atomicity', () => {
  let tempDir: string;
  const ownerId = 'owner-1';
  const username = 'alice';

  beforeEach(async () => {
    vi.clearAllMocks();
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'azur-album-test-'));
    config.DATA_DIR = tempDir;
  });

  it('creates the directory only after the DB insert succeeds', async () => {
    const albumDir = path.join(tempDir, 'users', username, 'new-album');

    mockDb.select
      .mockReturnValueOnce(createQueryBuilder([{ username }]))
      .mockReturnValueOnce(createQueryBuilder([]));

    mockDb.insert.mockReturnValue(
      createQueryBuilder([makeAlbum({ name: 'new-album', relativePath: 'new-album' })])
    );

    await createAlbum({ ownerId, name: 'new-album' });

    await expect(fs.access(albumDir)).resolves.toBeUndefined();
  });

  it('does not create the directory when the DB insert fails', async () => {
    const albumDir = path.join(tempDir, 'users', username, 'new-album');

    mockDb.select
      .mockReturnValueOnce(createQueryBuilder([{ username }]))
      .mockReturnValueOnce(createQueryBuilder([]));

    mockDb.insert.mockReturnValue(
      createQueryBuilder(Promise.reject(new Error('Simulated DB insert failure')))
    );

    await expect(createAlbum({ ownerId, name: 'new-album' })).rejects.toThrow(
      'Simulated DB insert failure'
    );

    await expect(fs.access(albumDir)).rejects.toThrow();
  });
});
