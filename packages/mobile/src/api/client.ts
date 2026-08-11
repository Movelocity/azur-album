import type { Album, ApiResponse, Asset, AssetListResult, LoginResult, User } from './types';

export class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

export function isValidBaseUrl(raw: string): boolean {
  try {
    const url = new URL(normalizeBaseUrl(raw));
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function probeServer(baseUrl: string, timeoutMs = 5000): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${normalizeBaseUrl(baseUrl)}/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

type TokenGetter = () => string | null;
type TokenSetter = (token: string | null) => Promise<void> | void;

let getAccessToken: TokenGetter = () => null;
let getRefreshToken: TokenGetter = () => null;
let setAccessToken: TokenSetter = () => undefined;
let setRefreshToken: TokenSetter = () => undefined;
let getBaseUrl: () => string | null = () => null;
let onUnauthorized: (() => void) | null = null;

export function configureApiClient(options: {
  getBaseUrl: () => string | null;
  getAccessToken: TokenGetter;
  getRefreshToken: TokenGetter;
  setAccessToken: TokenSetter;
  setRefreshToken: TokenSetter;
  onUnauthorized?: () => void;
}): void {
  getBaseUrl = options.getBaseUrl;
  getAccessToken = options.getAccessToken;
  getRefreshToken = options.getRefreshToken;
  setAccessToken = options.setAccessToken;
  setRefreshToken = options.setRefreshToken;
  onUnauthorized = options.onUnauthorized ?? null;
}

function requireBaseUrl(): string {
  const base = getBaseUrl();
  if (!base) {
    throw new ApiError('SERVER_NOT_CONFIGURED', 'Server URL is not configured');
  }
  return normalizeBaseUrl(base);
}

let refreshPromise: Promise<string> | null = null;

async function refreshAccessToken(): Promise<string> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    const base = requireBaseUrl();
    const refreshToken = getRefreshToken();
    const response = await fetch(`${base}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: refreshToken ? JSON.stringify({ refreshToken }) : undefined,
    });
    const json = (await response.json()) as ApiResponse<{ accessToken: string }>;
    if (!json.success || !json.data?.accessToken) {
      throw new ApiError(
        json.error?.code ?? 'INVALID_TOKEN',
        json.error?.message ?? 'Refresh token is invalid or expired',
      );
    }
    await setAccessToken(json.data.accessToken);
    return json.data.accessToken;
  })().finally(() => {
    refreshPromise = null;
  });

  return refreshPromise;
}

export async function apiRequest<T>(
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const base = requireBaseUrl();
  const url = `${base}/api${path}`;

  const makeRequest = async (token: string | null): Promise<Response> => {
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    return fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  };

  const initialToken = getAccessToken();
  let response = await makeRequest(initialToken);

  if (response.status === 401 && path !== '/auth/login' && path !== '/auth/refresh') {
    if (!initialToken && !getRefreshToken()) {
      throw new ApiError('UNAUTHORIZED', 'Authentication required');
    }
    try {
      const next = await refreshAccessToken();
      response = await makeRequest(next);
    } catch {
      await setAccessToken(null);
      await setRefreshToken(null);
      onUnauthorized?.();
      throw new ApiError('UNAUTHORIZED', 'Session expired. Please log in again.');
    }
  }

  let json: ApiResponse<T>;
  try {
    json = (await response.json()) as ApiResponse<T>;
  } catch {
    throw new ApiError('PARSE_ERROR', 'Invalid response from server');
  }

  if (!json.success) {
    throw new ApiError(json.error?.code ?? 'UNKNOWN_ERROR', json.error?.message ?? 'Unknown error');
  }

  return json.data;
}

export async function login(username: string, password: string): Promise<LoginResult> {
  return apiRequest<LoginResult>('POST', '/auth/login', { username, password });
}

export async function fetchMe(): Promise<User> {
  return apiRequest<User>('GET', '/auth/me');
}

export async function listAlbums(): Promise<Album[]> {
  return apiRequest<Album[]>('GET', '/albums');
}

export async function getAlbum(id: string): Promise<Album> {
  return apiRequest<Album>('GET', `/albums/${id}`);
}

export async function listAlbumAssets(
  albumId: string,
  params: { page?: number; limit?: number } = {},
): Promise<AssetListResult> {
  const search = new URLSearchParams();
  if (params.page) search.set('page', String(params.page));
  if (params.limit) search.set('limit', String(params.limit));
  const query = search.toString();
  return apiRequest<AssetListResult>(
    'GET',
    `/albums/${albumId}/assets${query ? `?${query}` : ''}`,
  );
}

export async function getAsset(id: string): Promise<Asset> {
  return apiRequest<Asset>('GET', `/assets/${id}`);
}

export function mediaUrl(path: string): string {
  const base = requireBaseUrl();
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  if (path.startsWith('/')) return `${base}${path}`;
  return `${base}/${path}`;
}

export function thumbnailUrl(assetId: string, size: '320' | '640' = '320'): string {
  return mediaUrl(`/api/assets/${assetId}/thumbnail?size=${size}`);
}

export function downloadUrl(assetId: string): string {
  return mediaUrl(`/api/assets/${assetId}/download`);
}

export function authHeaders(): Record<string, string> {
  const token = getAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function tusEndpoint(): string {
  return `${requireBaseUrl()}/files/`;
}
