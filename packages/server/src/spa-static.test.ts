import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import fastify from 'fastify';
import { createNotFoundHandler, isBackendRoute, registerSpaStatic } from '@/spa-static.js';

describe('spa-static', () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
  });

  async function createWebDist(files: Record<string, string>): Promise<string> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'azur-web-dist-'));
    tempDirs.push(dir);

    for (const [name, contents] of Object.entries(files)) {
      const filePath = path.join(dir, name);
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await fs.writeFile(filePath, contents);
    }

    return dir;
  }

  it('detects backend route prefixes', () => {
    expect(isBackendRoute('/api/albums')).toBe(true);
    expect(isBackendRoute('/files/upload-id')).toBe(true);
    expect(isBackendRoute('/docs')).toBe(true);
    expect(isBackendRoute('/health/ready')).toBe(true);
    expect(isBackendRoute('/albums')).toBe(false);
    expect(isBackendRoute('/login')).toBe(false);
  });

  it('serves built assets and falls back to index.html for SPA routes', async () => {
    const webDist = await createWebDist({
      'index.html': '<!doctype html><html><body>spa</body></html>',
      'assets/app.js': 'console.log("app")',
    });

    const app = fastify({ logger: false });
    await registerSpaStatic(app, webDist);
    app.setNotFoundHandler(createNotFoundHandler(webDist));

    const assetResponse = await app.inject({ method: 'GET', url: '/assets/app.js' });
    expect(assetResponse.statusCode).toBe(200);
    expect(assetResponse.body).toContain('console.log');

    const spaResponse = await app.inject({ method: 'GET', url: '/albums/123' });
    expect(spaResponse.statusCode).toBe(200);
    expect(spaResponse.body).toContain('spa');

    await app.close();
  });

  it('keeps API 404 responses as JSON when SPA hosting is enabled', async () => {
    const webDist = await createWebDist({
      'index.html': '<!doctype html><html><body>spa</body></html>',
    });

    const app = fastify({ logger: false });
    await registerSpaStatic(app, webDist);
    app.setNotFoundHandler(createNotFoundHandler(webDist));

    const response = await app.inject({ method: 'GET', url: '/api/not-found' });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Resource not found' },
    });

    await app.close();
  });
});
