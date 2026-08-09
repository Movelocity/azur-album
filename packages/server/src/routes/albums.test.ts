import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import jwt from 'jsonwebtoken';
import { execSync } from 'node:child_process';
import '@/test/utils.js';
import { buildApp } from '@/app.js';
import { mockDb } from '@/test/utils.js';
import { config } from '@/config.js';

describe('albums routes', () => {
  const ownerId = '11111111-1111-1111-1111-111111111111';
  const albumId = '22222222-2222-2222-2222-222222222222';
  const username = 'bob';

  beforeEach(async () => {
    mockDb.clear();
    config.DATA_DIR = await fs.mkdtemp(path.join(os.tmpdir(), 'azur-album-test-'));
  });

  afterEach(async () => {
    await fs.rm(config.DATA_DIR, { recursive: true, force: true });
  });

  function signToken(payload: object): string {
    return jwt.sign(payload, config.JWT_SECRET, { expiresIn: '15m' });
  }

  it('GET /api/albums/:id/cover returns 200 placeholder when cover thumbnail is missing', async () => {
    const album = {
      id: albumId,
      ownerId,
      parentId: null,
      name: 'Vacation',
      relativePath: 'vacation',
      coverAssetId: null,
      coverTemplateId: null,
      coverAssetIds: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    mockDb.setResults([[album], [album], []]);

    const token = signToken({
      id: ownerId,
      username,
      role: 'user',
      status: 'active',
    });

    const app = await buildApp();
    const response = await app.inject({
      method: 'GET',
      url: `/api/albums/${albumId}/cover`,
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('image/webp');
    expect(response.body.length).toBeGreaterThan(0);
  });

  it('POST /api/albums/:id/download returns a ZIP archive containing original assets', async () => {
    const assetId1 = '33333333-3333-3333-3333-333333333333';
    const assetId2 = '44444444-4444-4444-4444-444444444444';

    const album = {
      id: albumId,
      ownerId,
      parentId: null,
      name: 'Vacation',
      relativePath: 'vacation',
      coverAssetId: null,
      coverTemplateId: null,
      coverAssetIds: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const assetRows = [
      {
        id: assetId1,
        ownerId,
        albumId,
        filename: 'photo1.jpg',
        relativePath: 'vacation/photo1.jpg',
        fileSize: 5,
        mimeType: 'image/jpeg',
        checksum: 'a',
        fileMtime: new Date(),
        metadata: {},
        status: 'ready',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: assetId2,
        ownerId,
        albumId,
        filename: 'photo2.png',
        relativePath: 'vacation/photo2.png',
        fileSize: 5,
        mimeType: 'image/png',
        checksum: 'b',
        fileMtime: new Date(),
        metadata: {},
        status: 'ready',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];

    mockDb.setResults([[album], [album], [], [{ username }], assetRows]);

    const albumDir = path.join(config.DATA_DIR, 'users', username, album.relativePath);
    await fs.mkdir(albumDir, { recursive: true });
    await fs.writeFile(path.join(albumDir, 'photo1.jpg'), 'hello');
    await fs.writeFile(path.join(albumDir, 'photo2.png'), 'world');

    const token = signToken({
      id: ownerId,
      username,
      role: 'user',
      status: 'active',
    });

    const app = await buildApp();
    const response = await app.inject({
      method: 'POST',
      url: `/api/albums/${albumId}/download`,
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('application/zip');
    expect(response.headers['content-disposition']).toContain('attachment');

    const raw = response.rawPayload as Buffer;
    expect(raw.subarray(0, 2).toString()).toBe('PK');

    const zipPath = path.join(config.DATA_DIR, 'album.zip');
    await fs.writeFile(zipPath, raw);

    const listing = execSync(`unzip -l "${zipPath}"`).toString();
    expect(listing).toContain('photo1.jpg');
    expect(listing).toContain('photo2.png');

    const extractDir = path.join(config.DATA_DIR, 'extracted');
    execSync(`unzip -o "${zipPath}" -d "${extractDir}"`);
    await expect(fs.readFile(path.join(extractDir, 'photo1.jpg'), 'utf8')).resolves.toBe('hello');
    await expect(fs.readFile(path.join(extractDir, 'photo2.png'), 'utf8')).resolves.toBe('world');
  });

  it('POST /api/albums/:id/download returns 404 when album does not exist', async () => {
    mockDb.setResults([[]]);

    const token = signToken({
      id: ownerId,
      username,
      role: 'user',
      status: 'active',
    });

    const app = await buildApp();
    const response = await app.inject({
      method: 'POST',
      url: `/api/albums/${albumId}/download`,
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('ALBUM_NOT_FOUND');
  });

  it('GET /api/albums/:id allows readonly shared user to access the album', async () => {
    const sharedUserId = '55555555-5555-5555-5555-555555555555';

    const album = {
      id: albumId,
      ownerId,
      parentId: null,
      name: 'Vacation',
      relativePath: 'vacation',
      coverAssetId: null,
      coverTemplateId: null,
      coverAssetIds: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    // getAlbumAccess: album owner lookup, then share role lookup, then album details
    mockDb.setResults([[{ ownerId }], [{ role: 'readonly' }], [album]]);

    const token = signToken({
      id: sharedUserId,
      username: 'alice',
      role: 'user',
      status: 'active',
    });

    const app = await buildApp();
    const response = await app.inject({
      method: 'GET',
      url: `/api/albums/${albumId}`,
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.body);
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(albumId);
    expect(body.data.name).toBe('Vacation');
  });
});
