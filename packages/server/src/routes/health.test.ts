import { describe, it, expect, beforeEach } from 'vitest';
import '@/test/utils.js';
import { buildApp } from '@/app.js';
import { mockDb, mockSqliteClient } from '@/test/utils.js';

describe('health routes', () => {
  beforeEach(() => {
    mockDb.clear();
  });

  it('GET /health returns ok', async () => {
    const app = await buildApp();
    const response = await app.inject({ method: 'GET', url: '/health' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('GET /health/ready returns 200 when database is healthy', async () => {
    const app = await buildApp();
    const response = await app.inject({ method: 'GET', url: '/health/ready' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      ready: true,
      checks: { database: true },
    });
  });

  it('GET /health/ready returns 503 when database is unhealthy', async () => {
    mockSqliteClient.prepare.mockImplementation(() => {
      throw new Error('database down');
    });

    const app = await buildApp();
    const response = await app.inject({ method: 'GET', url: '/health/ready' });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({
      ready: false,
      checks: { database: false },
    });
  });
});
