import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { run } from './index.js';

describe('azur CLI', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            success: true,
            data: [
              {
                id: 'u-1',
                username: 'alice',
                email: 'alice@example.com',
                role: 'admin',
                status: 'active',
              },
              {
                id: 'u-2',
                username: 'bob',
                email: null,
                role: 'user',
                status: 'pending',
              },
            ],
          }),
      })
    );
    vi.spyOn(console, 'table').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('lists users when calling "users list"', async () => {
    await run(['--url', 'http://localhost:3000', '--api-key', 'secret', 'users', 'list']);

    expect(fetch).toHaveBeenCalledWith(
      'http://localhost:3000/api/users',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          Authorization: 'ApiKey secret',
        }),
      })
    );
    expect(console.table).toHaveBeenCalledWith([
      { id: 'u-1', username: 'alice', email: 'alice@example.com', role: 'admin', status: 'active' },
      { id: 'u-2', username: 'bob', email: '', role: 'user', status: 'pending' },
    ]);
  });

  it('prints raw JSON with --json', async () => {
    await run([
      '--url',
      'http://localhost:3000',
      '--api-key',
      'secret',
      '--json',
      'users',
      'list',
    ]);

    expect(console.log).toHaveBeenCalled();
    const output = JSON.parse(vi.mocked(console.log).mock.calls[0][0] as string);
    expect(output).toHaveLength(2);
    expect(output[0].username).toBe('alice');
  });
});
