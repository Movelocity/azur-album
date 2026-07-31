import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import jwt from 'jsonwebtoken';
import '@/test/utils.js';
import { buildApp } from '@/app.js';
import { config } from '@/config.js';

describe('admin routes', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'azur-admin-test-'));
    config.DATA_DIR = tempDir;
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  function signAdminToken(): string {
    return jwt.sign(
      {
        id: '00000000-0000-0000-0000-000000000000',
        username: 'admin',
        role: 'admin',
        status: 'active',
      },
      config.JWT_SECRET,
      { expiresIn: '15m' }
    );
  }

  describe('POST /api/admin/import', () => {
    it('rejects source paths outside DATA_DIR with 400', async () => {
      const app = await buildApp();
      const response = await app.inject({
        method: 'POST',
        url: '/api/admin/import',
        headers: {
          Authorization: `Bearer ${signAdminToken()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          userId: '11111111-1111-1111-1111-111111111111',
          sourcePath: '/tmp/outside-data-dir',
          targetAlbumPath: 'imports',
          mode: 'copy',
        }),
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('SOURCE_PATH_INVALID');
    });

    it('rejects relative source paths that escape DATA_DIR with 400', async () => {
      const app = await buildApp();
      const response = await app.inject({
        method: 'POST',
        url: '/api/admin/import',
        headers: {
          Authorization: `Bearer ${signAdminToken()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          userId: '11111111-1111-1111-1111-111111111111',
          sourcePath: '../outside-data-dir',
          targetAlbumPath: 'imports',
          mode: 'copy',
        }),
      });

      expect(response.statusCode).toBe(400);
      const body = JSON.parse(response.body);
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('SOURCE_PATH_INVALID');
    });
  });
});
