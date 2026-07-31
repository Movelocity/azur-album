const API_BASE = '/api';
const TOKEN_KEY = 'azur_album_access_token';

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

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export interface ApiRequestOptions {
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

export async function apiRequest<T>(
  method: string,
  path: string,
  body?: unknown,
  options: ApiRequestOptions = {},
): Promise<T> {
  const url = `${API_BASE}${path}`;
  const headers: Record<string, string> = {
    ...options.headers,
  };

  const token = getStoredToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: options.signal,
    credentials: 'include',
  });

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

export function getThumbnailUrl(assetId: string): string {
  return `${API_BASE}/assets/${assetId}/thumbnail`;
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

export async function deleteAsset(assetId: string): Promise<{ id: string }> {
  return apiRequest<{ id: string }>('DELETE', `/assets/${assetId}`);
}

export async function getAssetsByTag(tagId: string, limit = 50): Promise<AssetListResult> {
  return apiRequest<AssetListResult>('GET', `/assets?tags=${encodeURIComponent(tagId)}&limit=${limit}`);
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
