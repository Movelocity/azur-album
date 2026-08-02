import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from 'vitest';
import type { ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { AuthProvider, useAuth } from './AuthContext';
import { apiRequest } from '@/services/api';

vi.mock('@/services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/api')>();
  return {
    ...actual,
    apiRequest: vi.fn(),
    getStoredToken: vi.fn(() => null),
    setStoredToken: vi.fn(),
    setStoredRefreshToken: vi.fn(),
    clearStoredTokens: vi.fn(),
    startProactiveTokenRefresh: vi.fn(() => () => {}),
  };
});

const mockedApiRequest = vi.mocked(apiRequest);

function wrapper({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}

describe('AuthContext', () => {
  beforeAll(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { href: '' },
      writable: true,
    });
  });

  afterAll(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: window.location,
      writable: true,
    });
  });

  beforeEach(() => {
    mockedApiRequest.mockReset();
    window.location.href = '';
  });

  it('starts loading and becomes unauthenticated when no active session exists', async () => {
    mockedApiRequest.mockRejectedValueOnce(new Error('No active session'));

    const { result } = renderHook(() => useAuth(), { wrapper });

    expect(result.current.isLoading).toBe(true);
    expect(result.current.isAuthenticated).toBe(false);

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.user).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
  });

  it('logs in and exposes the authenticated user', async () => {
    mockedApiRequest.mockRejectedValueOnce(new Error('No active session'));

    const user = {
      id: '11111111-1111-1111-1111-111111111111',
      username: 'alice',
      email: 'alice@example.com',
      role: 'admin' as const,
      status: 'active' as const,
    };

    mockedApiRequest.mockResolvedValueOnce({
      user,
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
    });

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await result.current.login({ username: 'alice', password: 'secret' });

    await waitFor(() => expect(result.current.isAuthenticated).toBe(true));
    expect(result.current.user).toEqual(user);
    expect(result.current.accessToken).toBe('access-token');
  });
});
