import { describe, it, expect, beforeEach } from 'vitest';
import '@/test/utils.js';
import { buildApp } from '@/app.js';
import { mockDb } from '@/test/utils.js';

describe('auth routes', () => {
  beforeEach(() => {
    mockDb.clear();
  });

  it('first registered user becomes an active admin', async () => {
    mockDb.setResults([
      [], // existing user check
      [], // first user check
      [{ id: '11111111-1111-1111-1111-111111111111', username: 'alice', role: 'admin', status: 'active' }],
    ]);

    const app = await buildApp();
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'alice', password: 'secret' },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.success).toBe(true);
    expect(body.data.user.role).toBe('admin');
    expect(body.data.user.status).toBe('active');
    expect(body.data.accessToken).toBeDefined();
    expect(body.data.refreshToken).toBeDefined();
  });

  it('second registered user stays pending as a regular user', async () => {
    mockDb.setResults([
      [], // existing user check
      [{ id: '11111111-1111-1111-1111-111111111111' }], // first user already exists
      [{ id: '22222222-2222-2222-2222-222222222222', username: 'bob', role: 'user', status: 'pending' }],
    ]);

    const app = await buildApp();
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'bob', password: 'secret' },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.success).toBe(true);
    expect(body.data.user.role).toBe('user');
    expect(body.data.user.status).toBe('pending');
  });
});
