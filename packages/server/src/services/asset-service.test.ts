import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import { spawn } from 'node:child_process';
import sharp from 'sharp';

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
  config: { DATA_DIR: '', MEDIA_TIMEOUT_MS: 60_000 },
}));

vi.mock('@/queues/index.js', () => ({
  scanQueue: { add: vi.fn() },
  thumbnailQueue: { add: vi.fn() },
  keyframeQueue: { add: vi.fn() },
  closeQueues: vi.fn(),
}));

import { config } from '@/config.js';
import type { assets, albums } from '@/db/schema.js';
import {
  moveAsset,
  extractMetadata,
  generateThumbnails,
  sniffHeifContainer,
  resolveMediaMimeType,
} from './asset-service.js';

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
    coverTemplateId: null,
    coverAssetIds: null,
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

describe('extractMetadata', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'azur-metadata-test-'));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('extracts width and height from an image', async () => {
    const filePath = path.join(tempDir, 'photo.png');
    await sharp({
      create: {
        width: 800,
        height: 600,
        channels: 3,
        background: { r: 0, g: 0, b: 0 },
      },
    })
      .png()
      .toFile(filePath);

    const metadata = await extractMetadata(filePath, 'image/png');
    expect(metadata.width).toBe(800);
    expect(metadata.height).toBe(600);
  });

  it('extracts width, height and duration from a video', async () => {
    const filePath = path.join(tempDir, 'video.mp4');
    await new Promise<void>((resolve, reject) => {
      const proc = spawn('ffmpeg', [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'testsrc=duration=2:size=1280x720:rate=1',
        '-pix_fmt',
        'yuv420p',
        filePath,
      ]);
      proc.on('error', reject);
      proc.on('close', (code) => {
        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`ffmpeg exited with ${code}`));
        }
      });
    });

    const metadata = await extractMetadata(filePath, 'video/mp4');
    expect(metadata.width).toBe(1280);
    expect(metadata.height).toBe(720);
    expect(metadata.duration).toBeGreaterThanOrEqual(2);
  });
});

describe('HEIF sniffing and thumbnail fallback', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'azur-heif-test-'));
    config.DATA_DIR = tempDir;
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  async function writeMinimalHeif(filePath: string): Promise<void> {
    // Minimal ftyp box advertising heic — enough for sniffHeifContainer.
    const brands = Buffer.from('heicmif1heicmiaf', 'ascii');
    const size = Buffer.alloc(4);
    size.writeUInt32BE(8 + brands.length, 0);
    await fs.writeFile(filePath, Buffer.concat([size, Buffer.from('ftyp', 'ascii'), brands]));
  }

  it('detects HEIF containers even when the extension is .png', async () => {
    const filePath = path.join(tempDir, 'lie.png');
    await writeMinimalHeif(filePath);
    await expect(sniffHeifContainer(filePath)).resolves.toBe(true);
    await expect(resolveMediaMimeType(filePath, 'lie.png')).resolves.toBe('image/heic');
  });

  it('does not treat a real PNG as HEIF', async () => {
    const filePath = path.join(tempDir, 'photo.png');
    await sharp({
      create: {
        width: 16,
        height: 16,
        channels: 3,
        background: { r: 0, g: 0, b: 0 },
      },
    })
      .png()
      .toFile(filePath);

    await expect(sniffHeifContainer(filePath)).resolves.toBe(false);
    await expect(resolveMediaMimeType(filePath, 'photo.png')).resolves.toBe('image/png');
  });

  it('generates thumbnails for HEVC-HEIF via ffmpeg when sharp cannot decode', async () => {
    const sample = path.join(
      process.cwd(),
      '../../data/users/hollway/111222288/1000078299.png'
    );
    try {
      await fs.access(sample);
    } catch {
      // Sample only exists on the developer's machine; skip rather than fail CI.
      return;
    }

    const assetId = 'heif-thumb-test';
    const userId = 'user-heif';
    const result = await generateThumbnails(sample, userId, assetId);
    expect(result.thumb320).toBeTruthy();
    expect(result.thumb640).toBeTruthy();
    await expect(fs.access(result.thumb320!)).resolves.toBeUndefined();
    await expect(fs.access(result.thumb640!)).resolves.toBeUndefined();
  });
});
