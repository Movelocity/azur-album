const API_BASE = '/api';
const TOKEN_KEY = 'azur_album_access_token';
const REFRESH_TOKEN_KEY = 'azur_album_refresh_token';
const ACCESS_TOKEN_TTL_MS = 15 * 60 * 1000;
const PROACTIVE_REFRESH_INTERVAL_MS = ACCESS_TOKEN_TTL_MS - 60 * 1000;

const AUTH_PATHS_WITHOUT_REFRESH = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
]);

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  error?: {
    code: string;
    message: string;
  };
}

export class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function setStoredRefreshToken(token: string | null): void {
  if (token) {
    localStorage.setItem(REFRESH_TOKEN_KEY, token);
  } else {
    localStorage.removeItem(REFRESH_TOKEN_KEY);
  }
}

export function clearStoredTokens(): void {
  setStoredToken(null);
  setStoredRefreshToken(null);
}

export interface ApiRequestOptions {
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

let refreshPromise: Promise<string> | null = null;

function redirectToLogin(): void {
  if (typeof window !== 'undefined') {
    window.location.href = '/login';
  }
}

export async function refreshAccessToken(): Promise<string> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const storedRefreshToken = getStoredRefreshToken();
      const response = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: storedRefreshToken ? JSON.stringify({ refreshToken: storedRefreshToken }) : undefined,
      });

      const json = (await response.json()) as ApiResponse<{ accessToken: string }>;
      if (!json.success || !json.data?.accessToken) {
        throw new ApiError(
          json.error?.code ?? 'INVALID_TOKEN',
          json.error?.message ?? 'Refresh token is invalid or expired',
        );
      }

      setStoredToken(json.data.accessToken);
      return json.data.accessToken;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export function startProactiveTokenRefresh(
  onRefreshed: (accessToken: string) => void,
): () => void {
  let cancelled = false;

  const refresh = async () => {
    if (cancelled || !getStoredToken()) {
      return;
    }

    try {
      const accessToken = await refreshAccessToken();
      if (!cancelled) {
        onRefreshed(accessToken);
      }
    } catch {
      // The next API request will handle redirect to login.
    }
  };

  const intervalId = window.setInterval(() => {
    void refresh();
  }, PROACTIVE_REFRESH_INTERVAL_MS);

  return () => {
    cancelled = true;
    window.clearInterval(intervalId);
  };
}

export async function apiRequest<T>(
  method: string,
  path: string,
  body?: unknown,
  options: ApiRequestOptions = {},
): Promise<T> {
  const makeRequest = async (token: string | null): Promise<Response> => {
    const url = `${API_BASE}${path}`;
    const headers: Record<string, string> = {
      ...options.headers,
    };

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    return fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: options.signal,
      credentials: 'include',
    });
  };

  const initialToken = getStoredToken();
  let response = await makeRequest(initialToken);

  if (response.status === 401 && !AUTH_PATHS_WITHOUT_REFRESH.has(path)) {
    // If there was no access token to begin with, the user is simply not logged
    // in. Do not attempt refresh or redirect (which would break public pages).
    if (!initialToken) {
      throw new ApiError('UNAUTHORIZED', 'Authentication required');
    }

    try {
      const newToken = await refreshAccessToken();
      response = await makeRequest(newToken);
    } catch {
      clearStoredTokens();
      redirectToLogin();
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
    const code = json.error?.code ?? 'UNKNOWN_ERROR';
    const message = json.error?.message ?? 'An unknown error occurred';
    throw new ApiError(code, message);
  }

  return json.data;
}

export async function fetcher<T>(path: string): Promise<T> {
  return apiRequest<T>('GET', path);
}

export function getThumbnailUrl(assetId: string, size: '320' | '640' = '320'): string {
  const params = size === '320' ? '' : `?size=${size}`;
  return `${API_BASE}/assets/${assetId}/thumbnail${params}`;
}

export function getDownloadUrl(assetId: string): string {
  return `${API_BASE}/assets/${assetId}/download`;
}

export interface Tag {
  id: string;
  name: string;
  color: string | null;
  assetCount?: number;
}

export interface AssetTag {
  id: string;
  name: string;
  color: string | null;
}

export interface Asset {
  id: string;
  filename: string;
  mimeType: string;
  relativePath: string;
  fileSize: number;
  albumId: string;
  createdAt: string;
  metadata?: {
    width?: number;
    height?: number;
    duration?: number;
  };
  tags?: AssetTag[];
}

export interface Keyframe {
  id: string;
  intervalIndex: number;
  cachePath: string;
  selectedFrameTime: number;
  status: 'pending' | 'ready' | 'error';
}

export interface KeyframeListResult {
  keyframes: Keyframe[];
  duration: number;
}

export interface Album {
  id: string;
  ownerId?: string;
  parentId?: string | null;
  name: string;
  relativePath: string;
  coverAssetId: string | null;
  coverTemplateId?: string | null;
  coverAssetIds?: string[] | null;
  coverUrl?: string | null;
  coverAsset?: { id: string; filename: string } | null;
  createdAt: string;
  updatedAt?: string;
  assetCount?: number;
  /** Per-asset tag id lists, used to filter series by tags on the parent album page. */
  assetTagSets?: string[][];
  children?: Album[];
}

export interface AlbumUpdateInput {
  name?: string;
  parentId?: string | null;
  coverAssetId?: string | null;
  coverTemplateId?: string | null;
  coverAssetIds?: string[] | null;
}

export interface CoverSlot {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CoverTemplate {
  id: string;
  name: string;
  gridSize: number;
  slots: CoverSlot[];
  createdAt: string;
  updatedAt: string;
}

export interface CoverTemplateInput {
  name: string;
  gridSize?: number;
  slots: CoverSlot[];
}

export interface User {
  id: string;
  username: string;
  email: string | null;
  role: 'admin' | 'user';
  status: 'pending' | 'active' | 'disabled';
  rootPath: string;
  storageQuota: number;
  createdAt: string;
  updatedAt: string;
}

export async function createAlbum(input: { name: string; parentId?: string }): Promise<Album> {
  return apiRequest<Album>('POST', '/albums', input);
}

export async function moveAsset(assetId: string, albumId: string): Promise<Asset> {
  return apiRequest<Asset>('POST', `/assets/${assetId}/move`, { albumId });
}

export async function updateAlbum(id: string, input: AlbumUpdateInput): Promise<Album> {
  return apiRequest<Album>('PATCH', `/albums/${id}`, input);
}

export async function deleteAlbum(id: string): Promise<{ id: string }> {
  return apiRequest<{ id: string }>('DELETE', `/albums/${id}`);
}

export function getAlbumCoverUrl(id: string): string {
  return `${API_BASE}/albums/${id}/cover`;
}

export async function listCoverTemplates(): Promise<CoverTemplate[]> {
  return apiRequest<CoverTemplate[]>('GET', '/cover-templates');
}

export async function createCoverTemplate(input: CoverTemplateInput): Promise<CoverTemplate> {
  return apiRequest<CoverTemplate>('POST', '/cover-templates', input);
}

export async function updateCoverTemplate(
  id: string,
  input: Partial<CoverTemplateInput>
): Promise<CoverTemplate> {
  return apiRequest<CoverTemplate>('PATCH', `/cover-templates/${id}`, input);
}

export async function deleteCoverTemplate(id: string): Promise<{ id: string }> {
  return apiRequest<{ id: string }>('DELETE', `/cover-templates/${id}`);
}

export async function getUsers(): Promise<User[]> {
  return apiRequest<User[]>('GET', '/users');
}

export async function approveUser(id: string): Promise<User> {
  return apiRequest<User>('POST', `/users/${id}/approve`);
}

export async function enableUser(id: string): Promise<User> {
  return apiRequest<User>('POST', `/users/${id}/enable`);
}

export async function disableUser(id: string): Promise<User> {
  return apiRequest<User>('POST', `/users/${id}/disable`);
}

export async function deleteUser(id: string): Promise<{ id: string; username: string }> {
  return apiRequest<{ id: string; username: string }>('DELETE', `/users/${id}`);
}

export interface TagInput {
  name: string;
  color?: string;
}

export async function getTags(counts = false): Promise<Tag[]> {
  return apiRequest<Tag[]>('GET', `/tags${counts ? '?counts=true' : ''}`);
}

export async function createTag(input: TagInput): Promise<Tag> {
  return apiRequest<Tag>('POST', '/tags', input);
}

export async function updateTag(
  id: string,
  input: Partial<TagInput> & { color?: string | null },
): Promise<Tag> {
  return apiRequest<Tag>('PATCH', `/tags/${id}`, input);
}

export async function deleteTag(id: string): Promise<{ id: string }> {
  return apiRequest<{ id: string }>('DELETE', `/tags/${id}`);
}

export async function updateAssetTags(
  assetId: string,
  changes: { add?: string[]; remove?: string[] },
): Promise<void> {
  await apiRequest<unknown>('POST', `/assets/${assetId}/tags`, changes);
}

export interface AssetListResult {
  items: Asset[];
  total: number;
  page: number;
  limit: number;
}

export async function getAsset(assetId: string): Promise<Asset> {
  return apiRequest<Asset>('GET', `/assets/${assetId}`);
}

export async function getKeyframes(assetId: string): Promise<KeyframeListResult> {
  return apiRequest<KeyframeListResult>('GET', `/assets/${assetId}/keyframes`);
}

export function getKeyframeImageUrl(assetId: string, intervalIndex: number): string {
  return `${API_BASE}/assets/${assetId}/keyframes/${intervalIndex}/image`;
}

export interface KeyframeGenerateResult {
  jobId: string;
}

export interface KeyframeJobStatus {
  jobId: string;
  status: 'waiting' | 'active' | 'completed' | 'failed' | 'paused' | 'delayed';
  progress: number;
  failedReason: string | null;
}

export interface KeyframeSampleMeta {
  intervalSeconds: number;
  count: number;
  duration: number;
  timestamps: number[];
}

export interface KeyframeFromSamplesResult {
  count: number;
  keyframes: Array<{
    intervalIndex: number;
    selectedFrameTime: number;
    status: 'ready';
  }>;
}

export async function generateKeyframes(assetId: string): Promise<KeyframeGenerateResult> {
  return apiRequest<KeyframeGenerateResult>('POST', `/assets/${assetId}/keyframes/generate`);
}

export async function getKeyframeJobStatus(
  assetId: string,
  jobId: string,
): Promise<KeyframeJobStatus> {
  return apiRequest<KeyframeJobStatus>('GET', `/assets/${assetId}/keyframes/jobs/${jobId}`);
}

export async function createKeyframeSamples(
  assetId: string,
  intervalSeconds: number,
): Promise<KeyframeSampleMeta> {
  return apiRequest<KeyframeSampleMeta>('POST', `/assets/${assetId}/keyframes/samples`, {
    intervalSeconds,
  });
}

export async function getKeyframeSamples(assetId: string): Promise<KeyframeSampleMeta> {
  return apiRequest<KeyframeSampleMeta>('GET', `/assets/${assetId}/keyframes/samples`);
}

export function getKeyframeSampleImageUrl(assetId: string, index: number): string {
  return `${API_BASE}/assets/${assetId}/keyframes/samples/${index}/image`;
}

export async function commitKeyframesFromSamples(
  assetId: string,
  indices: number[],
): Promise<KeyframeFromSamplesResult> {
  return apiRequest<KeyframeFromSamplesResult>('POST', `/assets/${assetId}/keyframes/from-samples`, {
    indices,
  });
}

export async function deleteKeyframeSamples(assetId: string): Promise<{ id: string }> {
  return apiRequest<{ id: string }>('DELETE', `/assets/${assetId}/keyframes/samples`);
}

export async function deleteAsset(assetId: string): Promise<{ id: string }> {
  return apiRequest<{ id: string }>('DELETE', `/assets/${assetId}`);
}

export async function getAssetsByTag(tagId: string, limit = 50): Promise<AssetListResult> {
  return apiRequest<AssetListResult>('GET', `/assets?tags=${encodeURIComponent(tagId)}&limit=${limit}`);
}

export interface SearchParams {
  q?: string;
  type?: 'image' | 'video';
  tagIds?: string[];
  dateFrom?: string;
  dateTo?: string;
  sort?: 'newest' | 'oldest' | 'name' | 'size';
  page?: number;
  limit?: number;
}

export interface AlbumAssetStats {
  imageCount: number;
  videoCount: number;
  totalSize: number;
}

export interface AlbumAssetListResult extends AssetListResult {
  stats?: AlbumAssetStats;
}

export interface AlbumAssetsParams {
  tags?: boolean;
  stats?: boolean;
  type?: 'image' | 'video';
  q?: string;
  tagIds?: string[];
  sort?: 'newest' | 'oldest' | 'name' | 'size';
  page?: number;
  limit?: number;
}

export async function listAlbumAssets(
  albumId: string,
  params: AlbumAssetsParams = {},
): Promise<AlbumAssetListResult> {
  const searchParams = new URLSearchParams();
  if (params.tags) searchParams.set('tags', 'true');
  if (params.stats) searchParams.set('stats', 'true');
  if (params.type) searchParams.set('type', params.type);
  if (params.q) searchParams.set('q', params.q);
  if (params.tagIds && params.tagIds.length > 0) {
    searchParams.set('tagIds', params.tagIds.join(','));
  }
  if (params.sort) searchParams.set('sort', params.sort);
  if (params.page) searchParams.set('page', String(params.page));
  if (params.limit) searchParams.set('limit', String(params.limit));

  const query = searchParams.toString();
  return apiRequest<AlbumAssetListResult>(
    'GET',
    `/albums/${albumId}/assets${query ? `?${query}` : ''}`,
  );
}

export async function searchAssets(params: SearchParams): Promise<AssetListResult> {
  const searchParams = new URLSearchParams();
  if (params.q) searchParams.set('q', params.q);
  if (params.type) searchParams.set('type', params.type);
  if (params.tagIds && params.tagIds.length > 0) {
    searchParams.set('tagIds', params.tagIds.join(','));
  }
  if (params.dateFrom) searchParams.set('dateFrom', params.dateFrom);
  if (params.dateTo) searchParams.set('dateTo', params.dateTo);
  if (params.sort) searchParams.set('sort', params.sort);
  if (params.page) searchParams.set('page', String(params.page));
  if (params.limit) searchParams.set('limit', String(params.limit));

  const query = searchParams.toString();
  return apiRequest<AssetListResult>('GET', `/search${query ? `?${query}` : ''}`);
}

export async function triggerDownload(assetId: string, filename: string): Promise<void> {
  const url = getDownloadUrl(assetId);
  const headers: Record<string, string> = {};
  const token = getStoredToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(url, { headers, credentials: 'include' });
  if (!response.ok) {
    throw new ApiError('DOWNLOAD_FAILED', 'Failed to download file');
  }

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(objectUrl);
}

export async function downloadAlbum(albumId: string, albumName: string): Promise<void> {
  const url = `${API_BASE}/albums/${albumId}/download`;
  const headers: Record<string, string> = {};
  const token = getStoredToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    method: 'POST',
    headers,
    credentials: 'include',
  });

  if (!response.ok) {
    let message = '下载相册失败';
    try {
      const body = (await response.json()) as ApiResponse<unknown>;
      message = body.error?.message ?? message;
    } catch {
      message = `下载失败 (${response.status})`;
    }
    throw new ApiError('DOWNLOAD_FAILED', message);
  }

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = `${albumName}.zip`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(objectUrl);
}

export interface AlbumShare {
  userId: string;
  username: string;
  role: 'readonly' | 'editor';
  createdAt: string;
}

export interface AlbumShareInput {
  userId: string;
  role: 'readonly' | 'editor';
}

export async function getAlbumShares(albumId: string): Promise<AlbumShare[]> {
  return apiRequest<AlbumShare[]>('GET', `/albums/${albumId}/shares`);
}

export async function addAlbumShare(albumId: string, input: AlbumShareInput): Promise<AlbumShare> {
  return apiRequest<AlbumShare>('POST', `/albums/${albumId}/shares`, input);
}

export async function removeAlbumShare(albumId: string, userId: string): Promise<void> {
  await apiRequest<unknown>('DELETE', `/albums/${albumId}/shares/${userId}`);
}

export interface StorageStatsByUser {
  userId: string;
  username: string;
  totalSize: number;
  assetCount: number;
}

export interface StorageStatsByAlbum {
  albumId: string;
  ownerId?: string;
  relativePath: string;
  totalSize: number;
  assetCount: number;
}

export interface UploadTrendPoint {
  date: string;
  count: number;
  size: number;
}

export interface StorageStats {
  totalCapacity: number;
  usedSpace: number;
  freeSpace: number;
  assetCount: number;
  userCount: number;
  imageCount: number;
  videoCount: number;
  byUser: StorageStatsByUser[];
  byAlbum: StorageStatsByAlbum[];
  uploadTrend: UploadTrendPoint[];
}

export interface UserStats {
  userId: string;
  username: string;
  storageQuota: number;
  totalSize: number;
  assetCount: number;
  imageCount: number;
  videoCount: number;
  byAlbum: Omit<StorageStatsByAlbum, 'ownerId'>[];
  uploadTrend: UploadTrendPoint[];
}

export async function getStorageStats(): Promise<StorageStats> {
  return apiRequest<StorageStats>('GET', '/stats/storage');
}

export async function getCurrentUserStats(): Promise<UserStats> {
  return apiRequest<UserStats>('GET', '/users/me/stats');
}

export async function getUserStats(userId: string): Promise<UserStats> {
  return apiRequest<UserStats>('GET', `/users/${userId}/stats`);
}

export interface AdminSystemInfo {
  dataDir: string;
  keyframesEnabled: boolean;
  scanCleanupEmptyAlbums: boolean;
}

export interface AdminSettings {
  keyframesEnabled: boolean;
  scanCleanupEmptyAlbums: boolean;
}

export interface KeyframeRescanResult {
  enqueued: number;
  scannedUsers: number;
  userId: string | null;
}

export interface ScanJobStatus {
  jobId: string;
  state: string;
  progress: number | Record<string, unknown>;
  result?: unknown;
  failedReason?: string;
}

export async function getAdminSystemInfo(): Promise<AdminSystemInfo> {
  return apiRequest<AdminSystemInfo>('GET', '/admin/system');
}

export interface AdminServerInfo {
  port: number;
  lanAddresses: { address: string; interfaceName: string }[];
  urls: string[];
}

export async function getAdminServerInfo(): Promise<AdminServerInfo> {
  return apiRequest<AdminServerInfo>('GET', '/admin/server-info');
}

export async function getAdminSettings(): Promise<AdminSettings> {
  return apiRequest<AdminSettings>('GET', '/admin/settings');
}

export async function updateAdminSettings(
  settings: Partial<AdminSettings>
): Promise<AdminSettings> {
  return apiRequest<AdminSettings>('PATCH', '/admin/settings', settings);
}

export async function triggerKeyframeRescan(userId?: string): Promise<KeyframeRescanResult> {
  return apiRequest<KeyframeRescanResult>('POST', '/admin/keyframes/rescan', userId ? { userId } : {});
}

export async function triggerScan(userId?: string): Promise<{ jobId: string }> {
  return apiRequest<{ jobId: string }>('POST', '/admin/scan', userId ? { userId } : {});
}

export async function getScanJob(jobId: string): Promise<ScanJobStatus> {
  return apiRequest<ScanJobStatus>('GET', `/admin/scan/${jobId}`);
}
