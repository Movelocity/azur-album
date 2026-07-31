import { describe, it, expect, beforeAll } from 'vitest';
import { buildApp } from '@/app.js';
import type { FastifyInstance } from 'fastify';

describe('global error handling', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await buildApp();
  });

  it('returns 500 with unified format for unexpected errors', async () => {
    app.get('/__test-error', async () => {
      throw new Error('Something went wrong');
    });

    const response = await app.inject({
      method: 'GET',
      url: '/__test-error',
    });

    expect(response.statusCode).toBe(500);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('INTERNAL_SERVER_ERROR');
    expect(body.error.message).toBe('Something went wrong');
  });

  it('returns 400 for invalid UUID route parameter', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/albums/not-a-uuid',
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.payload);
    expect(body).toEqual({
      success: false,
      error: { code: 'INVALID_UUID', message: 'Invalid UUID parameter: id' },
    });
  });

  it('returns 404 for unknown routes', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/not-found',
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body).toEqual({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Resource not found' },
    });
  });
});
