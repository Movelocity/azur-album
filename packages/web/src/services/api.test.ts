import { describe, it, expect, vi, beforeEach } from 'vitest';
import { apiRequest, getStoredRefreshToken, getStoredToken, setStoredRefreshToken, setStoredToken, ApiError } from './api';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

function createLocalStorageMock() {
  let store: Record<string, string> = {};
  return {
    getItem: vi.fn((key: string) => store[key] ?? null),
    setItem: vi.fn((key: string, value: string) => {
      store[key] = value;
    }),
    removeItem: vi.fn((key: string) => {
      delete store[key];
    }),
    clear: vi.fn(() => {
      store = {};
    }),
  };
}

const localStorageMock = createLocalStorageMock();
vi.stubGlobal('localStorage', localStorageMock);

const locationMock = { href: '' };
vi.stubGlobal('window', { location: locationMock });

beforeEach(() => {
  mockFetch.mockReset();
  localStorageMock.clear();
  locationMock.href = '';
});

function createJsonResponse<T>(status: number, body: T) {
  return {
    status,
    json: async () => body,
  };
}

describe('apiRequest', () => {
  it('attaches Authorization header from localStorage', async () => {
    setStoredToken('token-123');
    mockFetch.mockResolvedValueOnce(
      createJsonResponse(200, { success: true, data: { ok: true } }),
    );

    await apiRequest<{ ok: boolean }>('GET', '/test');

    expect(mockFetch).toHaveBeenCalledWith(
      '/api/test',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer token-123' }),
      }),
    );
  });

  it('refreshes access token on 401 and retries the original request', async () => {
    setStoredToken('expired-token');
    setStoredRefreshToken('refresh-token');

    mockFetch
      .mockResolvedValueOnce(createJsonResponse(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'Expired' } }))
      .mockResolvedValueOnce(createJsonResponse(200, { success: true, data: { accessToken: 'new-token' } }))
      .mockResolvedValueOnce(createJsonResponse(200, { success: true, data: { ok: true } }));

    const result = await apiRequest<{ ok: boolean }>('GET', '/test');

    expect(result).toEqual({ ok: true });
    expect(getStoredToken()).toBe('new-token');
    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(mockFetch.mock.calls[1][1]).toEqual(
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ refreshToken: 'refresh-token' }),
      }),
    );
    expect(mockFetch.mock.calls[2][1].headers.Authorization).toBe('Bearer new-token');
  });

  it('clears token and redirects to login when refresh fails', async () => {
    setStoredToken('expired-token');
    setStoredRefreshToken('refresh-token');

    mockFetch
      .mockResolvedValueOnce(createJsonResponse(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'Expired' } }))
      .mockResolvedValueOnce(createJsonResponse(401, { success: false, error: { code: 'INVALID_TOKEN', message: 'Invalid refresh token' } }));

    await expect(apiRequest('GET', '/test')).rejects.toThrow('Session expired');

    expect(getStoredToken()).toBeNull();
    expect(getStoredRefreshToken()).toBeNull();
    expect(locationMock.href).toBe('/login');
  });

  it('does not refresh or redirect when no token was present', async () => {
    // No token in localStorage
    mockFetch.mockResolvedValueOnce(
      createJsonResponse(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'Expired' } }),
    );

    await expect(apiRequest('GET', '/test')).rejects.toThrow('Authentication required');

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(locationMock.href).toBe('');
  });

  it('does not refresh token for authentication endpoints', async () => {
    setStoredToken('expired-token');

    mockFetch.mockResolvedValueOnce(
      createJsonResponse(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'Expired' } }),
    );

    await expect(apiRequest('POST', '/auth/login', { username: 'x', password: 'y' })).rejects.toThrow(ApiError);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('deduplicates concurrent refresh attempts', async () => {
    setStoredToken('expired-token');
    setStoredRefreshToken('refresh-token');

    mockFetch
      .mockResolvedValueOnce(createJsonResponse(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'Expired' } }))
      .mockResolvedValueOnce(createJsonResponse(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'Expired' } }))
      .mockResolvedValueOnce(createJsonResponse(200, { success: true, data: { accessToken: 'new-token' } }))
      .mockResolvedValueOnce(createJsonResponse(200, { success: true, data: { id: 1 } }))
      .mockResolvedValueOnce(createJsonResponse(200, { success: true, data: { id: 2 } }));

    const [r1, r2] = await Promise.all([
      apiRequest<{ id: number }>('GET', '/a'),
      apiRequest<{ id: number }>('GET', '/b'),
    ]);

    expect(r1).toEqual({ id: 1 });
    expect(r2).toEqual({ id: 2 });
    expect(getStoredToken()).toBe('new-token');
    expect(mockFetch).toHaveBeenCalledTimes(5);
  });
});
