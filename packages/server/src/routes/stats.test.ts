import { describe, it, expect, beforeEach } from 'vitest';
import jwt from 'jsonwebtoken';
import '@/test/utils.js';
import { buildApp } from '@/app.js';
import { config } from '@/config.js';
import { mockDb } from '@/test/utils.js';

describe('stats routes', () => {
  beforeEach(() => {
    mockDb.clear();
  });

  function signToken(role: 'admin' | 'user'): string {
    return jwt.sign(
      {
        id: '00000000-0000-0000-0000-000000000000',
        username: role === 'admin' ? 'admin' : 'alice',
        role,
        status: 'active',
      },
      config.JWT_SECRET,
      { expiresIn: '15m' }
    );
  }

  describe('GET /api/stats/storage', () => {
    it('returns storage overview for admin', async () => {
      mockDb.setResults([
        [{ totalSize: 1024 * 1024 * 1024, assetCount: 42 }],
        [{ userCount: 5 }],
        [{ imageCount: 30 }],
        [{ videoCount: 12 }],
        [
          { userId: '11111111-1111-1111-1111-111111111111', username: 'alice', totalSize: 512000000, assetCount: 20 },
          { userId: '22222222-2222-2222-2222-222222222222', username: 'bob', totalSize: 256000000, assetCount: 10 },
        ],
        [
          { albumId: 'aaaa', ownerId: '11111111-1111-1111-1111-111111111111', relativePath: 'alice/travel', totalSize: 256000000, assetCount: 10 },
        ],
        [
          { date: '2024-01-01', count: 5, size: 1000000 },
          { date: '2024-01-02', count: 3, size: 500000 },
        ],
      ]);

      const app = await buildApp();
      const response = await app.inject({
        method: 'GET',
        url: '/api/stats/storage',
        headers: { Authorization: `Bearer ${signToken('admin')}` },
      });

      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.success).toBe(true);
      expect(body.data.assetCount).toBe(42);
      expect(body.data.userCount).toBe(5);
      expect(body.data.imageCount).toBe(30);
      expect(body.data.videoCount).toBe(12);
      expect(body.data.byUser).toHaveLength(2);
      expect(body.data.uploadTrend).toHaveLength(2);
    });

    it('rejects non-admin users', async () => {
      mockDb.setResults([]);

      const app = await buildApp();
      const response = await app.inject({
        method: 'GET',
        url: '/api/stats/storage',
        headers: { Authorization: `Bearer ${signToken('user')}` },
      });

      expect(response.statusCode).toBe(403);
      const body = response.json();
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('FORBIDDEN');
    });
  });

  describe('GET /api/users/me/stats', () => {
    it('returns current user stats', async () => {
      mockDb.setResults([
        [{ id: '00000000-0000-0000-0000-000000000000', username: 'alice', storageQuota: 10 * 1024 * 1024 * 1024 }],
        [{ totalSize: 512000000, assetCount: 20 }],
        [{ imageCount: 15 }],
        [{ videoCount: 5 }],
        [{ albumId: 'aaaa', relativePath: 'travel', totalSize: 256000000, assetCount: 10 }],
        [{ date: '2024-01-01', count: 5, size: 1000000 }],
      ]);

      const app = await buildApp();
      const response = await app.inject({
        method: 'GET',
        url: '/api/users/me/stats',
        headers: { Authorization: `Bearer ${signToken('user')}` },
      });

      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.success).toBe(true);
      expect(body.data.username).toBe('alice');
      expect(body.data.assetCount).toBe(20);
      expect(body.data.imageCount).toBe(15);
      expect(body.data.videoCount).toBe(5);
      expect(body.data.byAlbum).toHaveLength(1);
      expect(body.data.uploadTrend).toHaveLength(1);
    });

    it('requires authentication', async () => {
      mockDb.setResults([]);

      const app = await buildApp();
      const response = await app.inject({
        method: 'GET',
        url: '/api/users/me/stats',
      });

      expect(response.statusCode).toBe(401);
      const body = response.json();
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('UNAUTHORIZED');
    });
  });

  describe('GET /api/users/:id/stats', () => {
    it('returns stats for a specific user when admin', async () => {
      mockDb.setResults([
        [{ id: '11111111-1111-1111-1111-111111111111', username: 'alice', storageQuota: 10 * 1024 * 1024 * 1024 }],
        [{ totalSize: 512000000, assetCount: 20 }],
        [{ albumId: 'aaaa', relativePath: 'travel', totalSize: 256000000, assetCount: 10 }],
      ]);

      const app = await buildApp();
      const response = await app.inject({
        method: 'GET',
        url: '/api/users/11111111-1111-1111-1111-111111111111/stats',
        headers: { Authorization: `Bearer ${signToken('admin')}` },
      });

      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.success).toBe(true);
      expect(body.data.userId).toBe('11111111-1111-1111-1111-111111111111');
      expect(body.data.assetCount).toBe(20);
    });
  });
});
