export interface ApiErrorBody {
  code: string;
  message: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  error?: ApiErrorBody;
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

export interface Album {
  id: string;
  ownerId?: string;
  parentId?: string | null;
  name: string;
  relativePath: string;
  coverAssetId: string | null;
  coverUrl?: string | null;
  coverAsset?: { id: string; filename: string } | null;
  createdAt: string;
  updatedAt?: string;
  assetCount?: number;
  children?: Album[];
}

export interface Asset {
  id: string;
  albumId: string;
  ownerId: string;
  filename: string;
  relativePath: string;
  mimeType: string;
  /** Server field; prefer this over legacy `size`. */
  fileSize?: number;
  size?: number;
  width?: number | null;
  height?: number | null;
  duration?: number | null;
  /** Not always present — derive via mimeType / isVideoAsset(). */
  type?: 'image' | 'video';
  status: string;
  createdAt: string;
  uploadedAt?: string;
  updatedAt?: string;
  metadata?: Record<string, unknown>;
  tags?: { id: string; name: string; color: string | null }[];
}

export interface AssetListResult {
  items: Asset[];
  total: number;
  page: number;
  limit: number;
}

export interface LoginResult {
  accessToken: string;
  refreshToken: string;
  user: User;
}
