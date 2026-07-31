import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import jwt from 'jsonwebtoken';
import '@/test/utils.js';
import { buildApp } from '@/app.js';
import { config } from '@/config.js';
import { mockDb } from '@/test/utils.js';

describe('users routes', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'azur-users-test-'));
    config.DATA_DIR = tempDir;
    mockDb.clear();
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  function signAdminToken(userId = '00000000-0000-0000-0000-000000000000'): string {
    return jwt.sign(
      {
        id: userId,
        username: 'admin',
        role: 'admin',
        status: 'active',
      },
      config.JWT_SECRET,
      { expiresIn: '15m' },
    );
  }

  function signUserToken(userId: string): string {
    return jwt.sign(
      {
        id: userId,
        username: 'bob',
        role: 'user',
        status: 'active',
      },
      config.JWT_SECRET,
      { expiresIn: '15m' },
    );
  }

  describe('DELETE /api/users/:id', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const app = await buildApp();
      const response = await app.inject({
        method: 'DELETE',
        url: '/api/users/11111111-1111-1111-1111-111111111111',
      });

      expect(response.statusCode).toBe(401);
      const body = response.json();
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('UNAUTHORIZED');
    });

    it('rejects non-admin requests with 403', async () => {
      const app = await buildApp();
      const response = await app.inject({
        method: 'DELETE',
        url: '/api/users/11111111-1111-1111-1111-111111111111',
        headers: {
          Authorization: `Bearer ${signUserToken('22222222-2222-2222-2222-222222222222')}`,
        },
      });

      expect(response.statusCode).toBe(403);
      const body = response.json();
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('FORBIDDEN');
    });

    it('returns 404 when the user does not exist', async () => {
      mockDb.setResults([[]]);

      const app = await buildApp();
      const response = await app.inject({
        method: 'DELETE',
        url: '/api/users/11111111-1111-1111-1111-111111111111',
        headers: {
          Authorization: `Bearer ${signAdminToken()}`,
        },
      });

      expect(response.statusCode).toBe(404);
      const body = response.json();
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('USER_NOT_FOUND');
    });

    it('returns 400 when attempting to delete the current user', async () => {
      const adminId = '00000000-0000-0000-0000-000000000000';
      mockDb.setResults([[{ id: adminId, username: 'admin' }]]);

      const app = await buildApp();
      const response = await app.inject({
        method: 'DELETE',
        url: `/api/users/${adminId}`,
        headers: {
          Authorization: `Bearer ${signAdminToken(adminId)}`,
        },
      });

      expect(response.statusCode).toBe(400);
      const body = response.json();
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('CANNOT_DELETE_SELF');
    });

    it('deletes the user and their data directory', async () => {
      const userId = '11111111-1111-1111-1111-111111111111';
      const username = 'alice';
      mockDb.setResults([[{ id: userId, username }], []]);

      const userDir = path.join(config.DATA_DIR, 'users', username);
      await fs.mkdir(userDir, { recursive: true });
      await fs.writeFile(path.join(userDir, 'photo.jpg'), 'data');

      const app = await buildApp();
      const response = await app.inject({
        method: 'DELETE',
        url: `/api/users/${userId}`,
        headers: {
          Authorization: `Bearer ${signAdminToken()}`,
        },
      });

      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.success).toBe(true);
      expect(body.data).toEqual({ id: userId, username });

      await expect(fs.access(userDir)).rejects.toBeDefined();
    });
  });
});
