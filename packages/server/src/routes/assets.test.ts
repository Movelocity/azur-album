import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import jwt from 'jsonwebtoken';
import '@/test/utils.js';
import { buildApp } from '@/app.js';
import { mockDb } from '@/test/utils.js';
import { config } from '@/config.js';

describe('assets routes', () => {
  const ownerId = '11111111-1111-1111-1111-111111111111';
  const assetId = '22222222-2222-2222-2222-222222222222';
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

  it('GET /api/assets/:id/download supports Range requests', async () => {
    const relativePath = 'albums/sample.txt';
    const filePath = path.join(config.DATA_DIR, 'users', username, relativePath);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, 'Hello, World!');

    const asset = {
      id: assetId,
      ownerId,
      albumId: '33333333-3333-3333-3333-333333333333',
      filename: 'sample.txt',
      relativePath,
      fileSize: 13,
      mimeType: 'text/plain',
      checksum: 'abc',
      fileMtime: new Date(),
      metadata: {},
      status: 'ready' as const,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    mockDb.setResults([[asset], [{ username }]]);

    const token = signToken({
      id: ownerId,
      username,
      role: 'user',
      status: 'active',
    });

    const app = await buildApp();
    const response = await app.inject({
      method: 'GET',
      url: `/api/assets/${assetId}/download`,
      headers: {
        Authorization: `Bearer ${token}`,
        Range: 'bytes=0-4',
      },
    });

    expect(response.statusCode).toBe(206);
    expect(response.headers['content-range']).toBe('bytes 0-4/13');
    expect(response.headers['accept-ranges']).toBe('bytes');
    expect(response.headers['content-disposition']).toMatch(/^inline;/);
    expect(response.body).toBe('Hello');
  });

  it('GET /api/assets/:id/download serves full file as inline for preview clients', async () => {
    const relativePath = 'albums/sample.txt';
    const filePath = path.join(config.DATA_DIR, 'users', username, relativePath);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, 'Hello, World!');

    const asset = {
      id: assetId,
      ownerId,
      albumId: '33333333-3333-3333-3333-333333333333',
      filename: 'sample.txt',
      relativePath,
      fileSize: 13,
      mimeType: 'text/plain',
      checksum: 'abc',
      fileMtime: new Date(),
      metadata: {},
      status: 'ready' as const,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    mockDb.setResults([[asset], [{ username }]]);

    const token = signToken({
      id: ownerId,
      username,
      role: 'user',
      status: 'active',
    });

    const app = await buildApp();
    const response = await app.inject({
      method: 'GET',
      url: `/api/assets/${assetId}/download`,
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-disposition']).toMatch(/^inline;/);
    expect(response.body).toBe('Hello, World!');
  });
});
