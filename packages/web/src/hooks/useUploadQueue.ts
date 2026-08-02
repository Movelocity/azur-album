import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as tus from 'tus-js-client';
import { useAuth } from '@/contexts/AuthContext';
import type { Asset } from '@/services/api';

export type UploadStatus = 'pending' | 'uploading' | 'paused' | 'success' | 'error' | 'cancelled';

export interface UploadItem {
  id: string;
  file: File;
  upload?: tus.Upload;
  progress: number;
  bytesUploaded: number;
  bytesTotal: number;
  speed: number;
  status: UploadStatus;
  error?: string;
  lastUpdateTime: number;
  lastBytesUploaded: number;
}

interface UseUploadQueueOptions {
  targetAlbumPath: string;
  onAssetCreated?: (asset: Asset) => void;
}

function extractErrorMessage(err: Error | tus.DetailedError): string {
  if (err instanceof tus.DetailedError && err.originalResponse) {
    const body = err.originalResponse.getBody();
    if (body) return body;
  }
  return err.message;
}

function createUploadId(file: File): string {
  return `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function useUploadQueue({ targetAlbumPath, onAssetCreated }: UseUploadQueueOptions) {
  const { user } = useAuth();
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [globalPaused, setGlobalPaused] = useState(false);
  const uploadsRef = useRef(uploads);
  const globalPausedRef = useRef(globalPaused);
  const onAssetCreatedRef = useRef(onAssetCreated);

  useEffect(() => {
    uploadsRef.current = uploads;
  }, [uploads]);

  useEffect(() => {
    globalPausedRef.current = globalPaused;
  }, [globalPaused]);

  useEffect(() => {
    onAssetCreatedRef.current = onAssetCreated;
  }, [onAssetCreated]);

  const updateUpload = useCallback((id: string, updates: Partial<UploadItem>) => {
    setUploads((prev) => prev.map((item) => (item.id === id ? { ...item, ...updates } : item)));
  }, []);

  const removeUpload = useCallback((id: string) => {
    setUploads((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const startUpload = useCallback(
    (uploadItem: UploadItem) => {
      if (!user || !targetAlbumPath) return;

      const upload = new tus.Upload(uploadItem.file, {
        endpoint: '/files/',
        retryDelays: [0, 1000, 3000, 5000],
        metadata: {
          filename: uploadItem.file.name,
          targetAlbumPath,
        },
        onError: (err) => {
          setUploads((prev) =>
            prev.map((item) =>
              item.id === uploadItem.id
                ? { ...item, status: 'error', error: extractErrorMessage(err) }
                : item,
            ),
          );
        },
        onProgress: (bytesUploaded, bytesTotal) => {
          const now = Date.now();
          setUploads((prev) =>
            prev.map((item) => {
              if (item.id !== uploadItem.id) return item;
              const timeDelta = (now - item.lastUpdateTime) / 1000;
              const byteDelta = bytesUploaded - item.lastBytesUploaded;
              const speed = timeDelta > 0 ? byteDelta / timeDelta : item.speed;
              return {
                ...item,
                progress: bytesTotal > 0 ? (bytesUploaded / bytesTotal) * 100 : 0,
                bytesUploaded,
                bytesTotal,
                speed,
                lastUpdateTime: now,
                lastBytesUploaded: bytesUploaded,
              };
            }),
          );
        },
        onSuccess: (payload) => {
          setUploads((prev) =>
            prev.map((item) =>
              item.id === uploadItem.id
                ? {
                    ...item,
                    status: 'success',
                    progress: 100,
                    bytesUploaded: item.bytesTotal,
                    speed: 0,
                  }
                : item,
            ),
          );

          try {
            const body = payload.lastResponse.getBody();
            const parsed = JSON.parse(body) as { success: boolean; data: Asset };
            if (parsed.success && parsed.data) {
              onAssetCreatedRef.current?.(parsed.data);
            }
          } catch {
            // Ignore parse failures; the upload itself succeeded.
          }
        },
      });

      upload.start();
      updateUpload(uploadItem.id, {
        upload,
        status: 'uploading',
        lastUpdateTime: Date.now(),
        lastBytesUploaded: 0,
      });
    },
    [targetAlbumPath, updateUpload, user],
  );

  const addFiles = useCallback(
    (files: FileList | File[] | null) => {
      if (!files || files.length === 0 || !targetAlbumPath) return;

      const fileArray = Array.from(files);
      const newItems: UploadItem[] = fileArray.map((file) => ({
        id: createUploadId(file),
        file,
        progress: 0,
        bytesUploaded: 0,
        bytesTotal: file.size,
        speed: 0,
        status: 'pending',
        lastUpdateTime: Date.now(),
        lastBytesUploaded: 0,
      }));

      setUploads((prev) => [...prev, ...newItems]);

      if (!globalPausedRef.current) {
        for (const item of newItems) {
          startUpload(item);
        }
      }
    },
    [startUpload, targetAlbumPath],
  );

  const pauseUpload = useCallback(
    (id: string) => {
      const item = uploadsRef.current.find((u) => u.id === id);
      if (!item?.upload || item.status !== 'uploading') return;
      item.upload.abort();
      updateUpload(id, { status: 'paused', speed: 0 });
    },
    [updateUpload],
  );

  const resumeUpload = useCallback(
    (id: string) => {
      const item = uploadsRef.current.find((u) => u.id === id);
      if (!item?.upload || item.status !== 'paused') return;
      item.upload.start();
      updateUpload(id, { status: 'uploading', lastUpdateTime: Date.now(), lastBytesUploaded: item.bytesUploaded });
    },
    [updateUpload],
  );

  const cancelUpload = useCallback(
    (id: string) => {
      const item = uploadsRef.current.find((u) => u.id === id);
      if (item?.upload && (item.status === 'uploading' || item.status === 'paused')) {
        item.upload.abort(true);
      }
      removeUpload(id);
    },
    [removeUpload],
  );

  const pauseAll = useCallback(() => {
    setGlobalPaused(true);
    for (const item of uploadsRef.current) {
      if (item.status === 'uploading' && item.upload) {
        item.upload.abort();
        updateUpload(item.id, { status: 'paused', speed: 0 });
      }
    }
  }, [updateUpload]);

  const resumeAll = useCallback(() => {
    setGlobalPaused(false);
    for (const item of uploadsRef.current) {
      if (item.status === 'paused' && item.upload) {
        item.upload.start();
        updateUpload(item.id, {
          status: 'uploading',
          lastUpdateTime: Date.now(),
          lastBytesUploaded: item.bytesUploaded,
        });
      } else if (item.status === 'pending') {
        startUpload(item);
      }
    }
  }, [startUpload, updateUpload]);

  const clearFinished = useCallback(() => {
    setUploads((prev) => prev.filter((item) => item.status === 'uploading' || item.status === 'paused' || item.status === 'pending'));
  }, []);

  const stats = useMemo(() => {
    const total = uploads.length;
    const completed = uploads.filter((u) => u.status === 'success' || u.status === 'error' || u.status === 'cancelled').length;
    const active = uploads.filter((u) => u.status === 'uploading' || u.status === 'pending').length;
    const paused = uploads.filter((u) => u.status === 'paused').length;
    const allFinished = total > 0 && active === 0 && paused === 0;
    const hasActive = active > 0 || paused > 0;
    return { total, completed, active, paused, allFinished, hasActive };
  }, [uploads]);

  return {
    uploads,
    stats,
    globalPaused,
    addFiles,
    pauseUpload,
    resumeUpload,
    cancelUpload,
    pauseAll,
    resumeAll,
    clearFinished,
  };
}
