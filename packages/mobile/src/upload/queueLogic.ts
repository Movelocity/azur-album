export type UploadStatus =
  | 'pending'
  | 'uploading'
  | 'paused'
  | 'success'
  | 'error'
  | 'cancelled';

export interface PersistedUploadItem {
  id: string;
  localUri: string;
  filename: string;
  mimeType: string;
  bytesTotal: number;
  bytesUploaded: number;
  progress: number;
  status: UploadStatus;
  targetAlbumPath: string;
  error?: string;
  tusUploadUrl?: string;
  updatedAt: number;
}

export interface LocalMediaFile {
  uri: string;
  filename: string;
  mimeType: string;
  size: number;
}

export const DEFAULT_MAX_CONCURRENT = 2;
export const HARD_MAX_CONCURRENT = 3;
/** One chunk in memory via FileHandle; larger = fewer LAN round-trips. 4MB balances throughput and mobile retry cost. */
export const TUS_CHUNK_SIZE = 4 * 1024 * 1024;
/** Cap React re-renders from XHR upload progress. */
export const PROGRESS_UI_MIN_INTERVAL_MS = 200;
/** Avoid AsyncStorage writes on every progress tick. */
export const QUEUE_PERSIST_DEBOUNCE_MS = 800;

export function createUploadId(filename: string): string {
  return `${filename}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function clampConcurrency(value: number): number {
  return Math.min(HARD_MAX_CONCURRENT, Math.max(1, Math.floor(value)));
}

export function nextItemsToStart(
  items: PersistedUploadItem[],
  options: { globalPaused: boolean; maxConcurrent: number },
): string[] {
  if (options.globalPaused) return [];
  const uploading = items.filter((item) => item.status === 'uploading').length;
  let slots = clampConcurrency(options.maxConcurrent) - uploading;
  if (slots <= 0) return [];

  const ids: string[] = [];
  for (const item of items) {
    if (slots <= 0) break;
    if (item.status === 'pending') {
      ids.push(item.id);
      slots -= 1;
    }
  }
  return ids;
}

export function markUploading(
  items: PersistedUploadItem[],
  id: string,
): PersistedUploadItem[] {
  return items.map((item) =>
    item.id === id
      ? { ...item, status: 'uploading' as const, error: undefined, updatedAt: Date.now() }
      : item,
  );
}

export function markProgress(
  items: PersistedUploadItem[],
  id: string,
  bytesUploaded: number,
  bytesTotal: number,
): PersistedUploadItem[] {
  return items.map((item) => {
    if (item.id !== id) return item;
    // Never let the reported progress move backwards. tus-js-client can emit
    // a lower offset after a retry / resume, which looks like the bar jumping
    // back; we clamp to the previous value instead.
    const clampedUploaded = Math.max(bytesUploaded, item.bytesUploaded);
    return {
      ...item,
      bytesUploaded: clampedUploaded,
      bytesTotal,
      progress: bytesTotal > 0 ? (clampedUploaded / bytesTotal) * 100 : 0,
      updatedAt: Date.now(),
    };
  });
}

export function markSuccess(items: PersistedUploadItem[], id: string): PersistedUploadItem[] {
  return items.map((item) =>
    item.id === id
      ? {
          ...item,
          status: 'success' as const,
          progress: 100,
          bytesUploaded: item.bytesTotal,
          updatedAt: Date.now(),
        }
      : item,
  );
}

export function markError(
  items: PersistedUploadItem[],
  id: string,
  error: string,
): PersistedUploadItem[] {
  return items.map((item) =>
    item.id === id
      ? { ...item, status: 'error' as const, error, updatedAt: Date.now() }
      : item,
  );
}

export function markPaused(items: PersistedUploadItem[], id: string): PersistedUploadItem[] {
  return items.map((item) =>
    item.id === id ? { ...item, status: 'paused' as const, updatedAt: Date.now() } : item,
  );
}

export function retryItem(items: PersistedUploadItem[], id: string): PersistedUploadItem[] {
  return items.map((item) =>
    item.id === id
      ? { ...item, status: 'pending' as const, error: undefined, updatedAt: Date.now() }
      : item,
  );
}

export function restoreInterruptedUploads(items: PersistedUploadItem[]): PersistedUploadItem[] {
  return items.map((item) =>
    item.status === 'uploading'
      ? { ...item, status: 'pending' as const, updatedAt: Date.now() }
      : item,
  );
}

export function enqueueFiles(
  existing: PersistedUploadItem[],
  files: LocalMediaFile[],
  targetAlbumPath: string,
): PersistedUploadItem[] {
  const created = files.map((file) => ({
    id: createUploadId(file.filename),
    localUri: file.uri,
    filename: file.filename,
    mimeType: file.mimeType,
    bytesTotal: file.size,
    bytesUploaded: 0,
    progress: 0,
    status: 'pending' as const,
    targetAlbumPath,
    updatedAt: Date.now(),
  }));
  return [...existing, ...created];
}
