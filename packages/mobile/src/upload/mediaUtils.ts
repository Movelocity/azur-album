import type { Album } from '@/api/types';
import type { UploadStatus } from '@/upload/queueLogic';

export type AlbumTarget = { path: string; label: string };

export function flattenAlbumTargets(albums: Album[]): AlbumTarget[] {
  const result: AlbumTarget[] = [];
  for (const album of albums) {
    result.push({ path: album.relativePath, label: album.name });
    for (const child of album.children ?? []) {
      result.push({
        path: child.relativePath,
        label: `${album.name} / ${child.name}`,
      });
    }
  }
  return result;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function uploadStatusLabel(status: UploadStatus): string {
  switch (status) {
    case 'pending':
      return '等待中';
    case 'uploading':
      return '上传中';
    case 'paused':
      return '已暂停';
    case 'success':
      return '已完成';
    case 'error':
      return '失败';
    case 'cancelled':
      return '已取消';
    default:
      return status;
  }
}

const MEDIA_EXT = /\.(jpe?g|png|gif|webp|heic|heif|avif|bmp|tiff?|mp4|mov|m4v|webm|mkv|avi)$/i;

/** Accept shared/picked items that look like images or videos (OEM often sends wildcard or octet-stream). */
export function isLikelyMedia(input: {
  mimeType?: string | null;
  filename?: string | null;
  uri?: string | null;
}): boolean {
  const mime = (input.mimeType ?? '').toLowerCase();
  if (mime.startsWith('image/') || mime.startsWith('video/')) return true;
  const name = input.filename || input.uri || '';
  return MEDIA_EXT.test(name);
}

export function guessMimeType(input: {
  mimeType?: string | null;
  filename?: string | null;
}): string {
  const mime = input.mimeType?.trim();
  if (mime && mime !== 'application/octet-stream' && mime !== '*/*') return mime;
  const name = (input.filename ?? '').toLowerCase();
  if (/\.(jpe?g)$/.test(name)) return 'image/jpeg';
  if (/\.png$/.test(name)) return 'image/png';
  if (/\.gif$/.test(name)) return 'image/gif';
  if (/\.webp$/.test(name)) return 'image/webp';
  if (/\.(heic|heif)$/.test(name)) return 'image/heic';
  if (/\.mp4$/.test(name)) return 'video/mp4';
  if (/\.mov$/.test(name)) return 'video/quicktime';
  if (/\.webm$/.test(name)) return 'video/webm';
  if (/\.(png|jpe?g|gif|webp|heic|heif|avif|bmp|tiff?)$/.test(name)) return 'image/*';
  if (/\.(mp4|mov|m4v|webm|mkv|avi)$/.test(name)) return 'video/*';
  return mime || 'application/octet-stream';
}

/** API returns mimeType; some clients also send a derived `type`. */
export function isVideoAsset(asset: {
  type?: string | null;
  mimeType?: string | null;
  filename?: string | null;
}): boolean {
  if (asset.type === 'video') return true;
  const mime = (asset.mimeType ?? '').toLowerCase();
  if (mime.startsWith('video/')) return true;
  return /\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(asset.filename ?? '');
}

export function isHeicLikeImage(asset: {
  mimeType?: string | null;
  filename?: string | null;
}): boolean {
  const mime = (asset.mimeType ?? '').toLowerCase();
  if (mime === 'image/heic' || mime === 'image/heif') return true;
  return /\.(heic|heif)$/i.test(asset.filename ?? '');
}

/**
 * Whether Android's Image decoder can usually show the original bytes.
 * HEIC/HEIF/AVIF fall back to server WebP thumbnails.
 */
export function canPreviewOriginalImage(asset: {
  type?: string | null;
  mimeType?: string | null;
  filename?: string | null;
}): boolean {
  if (isVideoAsset(asset) || isHeicLikeImage(asset)) return false;
  const mime = (asset.mimeType ?? '').toLowerCase();
  if (mime === 'image/avif') return false;
  if (
    mime === 'image/jpeg' ||
    mime === 'image/jpg' ||
    mime === 'image/png' ||
    mime === 'image/gif' ||
    mime === 'image/webp' ||
    mime === 'image/bmp'
  ) {
    return true;
  }
  if (mime.startsWith('image/')) return true;
  return /\.(jpe?g|png|gif|webp|bmp)$/i.test(asset.filename ?? '');
}
