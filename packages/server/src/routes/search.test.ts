import { describe, it, expect, beforeEach } from 'vitest';
import jwt from 'jsonwebtoken';
import '@/test/utils.js';
import { buildApp } from '@/app.js';
import { mockDb } from '@/test/utils.js';
import { config } from '@/config.js';

describe('search routes', () => {
  const ownerId = '11111111-1111-1111-1111-111111111111';
  const assetId = '22222222-2222-2222-2222-222222222222';
  const albumId = '33333333-3333-3333-3333-333333333333';
  const tagId = '44444444-4444-4444-4444-444444444444';

  beforeEach(() => {
    mockDb.clear();
  });

  function signToken(payload: object): string {
    return jwt.sign(payload, config.JWT_SECRET, { expiresIn: '15m' });
  }

  function makeAsset(overrides: Record<string, unknown> = {}) {
    return {
      id: assetId,
      ownerId,
      albumId,
      filename: 'beach.jpg',
      relativePath: 'vacation/beach.jpg',
      fileSize: 1024,
      mimeType: 'image/jpeg',
      checksum: 'abc',
      fileMtime: new Date(),
      metadata: {},
      status: 'ready' as const,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides,
    };
  }

  it('GET /api/search returns paginated results', async () => {
    const asset = makeAsset();

    mockDb.setResults([
      [{ count: 1 }],
      [asset],
      [{ assetId, tagId, tagName: 'Summer', tagColor: '#ff0000' }],
    ]);

    const token = signToken({
      id: ownerId,
      username: 'alice',
      role: 'user',
      status: 'active',
    });

    const app = await buildApp();
    const response = await app.inject({
      method: 'GET',
      url: '/api/search?q=beach&type=image&sort=newest&page=1&limit=10',
      headers: { Authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.success).toBe(true);
    expect(body.data.items).toHaveLength(1);
    expect(body.data.items[0].id).toBe(assetId);
    expect(body.data.items[0].tags).toEqual([
      { id: tagId, name: 'Summer', color: '#ff0000' },
    ]);
    expect(body.data.total).toBe(1);
    expect(body.data.page).toBe(1);
    expect(body.data.limit).toBe(10);
  });

  it('GET /api/search filters by tagIds and date range', async () => {
    const asset = makeAsset({ filename: 'sunset.mp4', mimeType: 'video/mp4' });

    mockDb.setResults([[{ count: 1 }], [asset], []]);

    const token = signToken({
      id: ownerId,
      username: 'alice',
      role: 'user',
      status: 'active',
    });

    const app = await buildApp();
    const response = await app.inject({
      method: 'GET',
      url: `/api/search?tagIds=${tagId}&dateFrom=2024-01-01T00:00:00Z&dateTo=2024-12-31T23:59:59Z`,
      headers: { Authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.success).toBe(true);
    expect(body.data.items).toHaveLength(1);
    expect(body.data.items[0].mimeType).toBe('video/mp4');
  });

  it('GET /api/search returns empty results when no assets match', async () => {
    mockDb.setResults([[{ count: 0 }], [], []]);

    const token = signToken({
      id: ownerId,
      username: 'alice',
      role: 'user',
      status: 'active',
    });

    const app = await buildApp();
    const response = await app.inject({
      method: 'GET',
      url: '/api/search?q=nothing',
      headers: { Authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.success).toBe(true);
    expect(body.data.items).toEqual([]);
    expect(body.data.total).toBe(0);
  });

  it('GET /api/search rejects invalid query parameters', async () => {
    const token = signToken({
      id: ownerId,
      username: 'alice',
      role: 'user',
      status: 'active',
    });

    const app = await buildApp();
    const response = await app.inject({
      method: 'GET',
      url: '/api/search?page=0',
      headers: { Authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(400);
    const body = response.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('INVALID_INPUT');
  });

  it('GET /api/search requires authentication', async () => {
    const app = await buildApp();
    const response = await app.inject({
      method: 'GET',
      url: '/api/search',
    });

    expect(response.statusCode).toBe(401);
  });
});
