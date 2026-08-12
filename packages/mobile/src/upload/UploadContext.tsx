import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import * as tus from 'tus-js-client';
import { authHeaders, tusEndpoint } from '@/api/client';
import { useSession } from '@/session/SessionContext';
import { loadQueueJson, saveQueueJson } from '@/session/storage';
import {
  DEFAULT_MAX_CONCURRENT,
  PROGRESS_UI_MIN_INTERVAL_MS,
  QUEUE_PERSIST_DEBOUNCE_MS,
  TUS_CHUNK_SIZE,
  enqueueFiles,
  markError,
  markPaused,
  markProgress,
  markSuccess,
  markUploading,
  nextItemsToStart,
  restoreInterruptedUploads,
  retryItem,
  type LocalMediaFile,
  type PersistedUploadItem,
} from '@/upload/queueLogic';
import { ExpoTusFileReader } from '@/upload/tusFileReader';

const tusFileReader = new ExpoTusFileReader();

interface UploadContextValue {
  items: PersistedUploadItem[];
  globalPaused: boolean;
  ready: boolean;
  enqueue: (files: LocalMediaFile[], targetAlbumPath?: string) => void;
  pauseItem: (id: string) => void;
  resumeItem: (id: string) => void;
  retry: (id: string) => void;
  cancel: (id: string) => void;
  pauseAll: () => void;
  resumeAll: () => void;
  clearFinished: () => void;
}

const UploadContext = createContext<UploadContextValue | null>(null);

function extractErrorMessage(err: Error | tus.DetailedError): string {
  if (err instanceof tus.DetailedError && err.originalResponse) {
    const body = err.originalResponse.getBody();
    if (body) return body;
  }
  return err.message;
}

export function UploadProvider({ children }: { children: ReactNode }) {
  const { user, accessToken, targetAlbumPath } = useSession();
  const [items, setItems] = useState<PersistedUploadItem[]>([]);
  const [globalPaused, setGlobalPaused] = useState(false);
  const [ready, setReady] = useState(false);
  const itemsRef = useRef(items);
  const globalPausedRef = useRef(globalPaused);
  const uploadsRef = useRef(new Map<string, tus.Upload>());
  const startingRef = useRef(new Set<string>());
  const pumpRef = useRef<() => void>(() => undefined);
  const progressFlushAtRef = useRef(new Map<string, number>());

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  useEffect(() => {
    globalPausedRef.current = globalPaused;
  }, [globalPaused]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const raw = await loadQueueJson();
      if (cancelled) return;
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as PersistedUploadItem[];
          setItems(restoreInterruptedUploads(parsed));
        } catch {
          setItems([]);
        }
      }
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Debounce persistence — progress ticks must not hit AsyncStorage every frame.
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      void saveQueueJson(JSON.stringify(itemsRef.current));
    }, QUEUE_PERSIST_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [items, ready]);

  // Flush queued persist on unmount so the last progress/status is not lost.
  useEffect(() => {
    return () => {
      if (!ready) return;
      void saveQueueJson(JSON.stringify(itemsRef.current));
    };
  }, [ready]);

  const startUpload = useCallback(
    (item: PersistedUploadItem) => {
      if (!user || !accessToken) return;
      if (startingRef.current.has(item.id) || uploadsRef.current.has(item.id)) return;

      startingRef.current.add(item.id);
      setItems((prev) => markUploading(prev, item.id));

      const file = {
        uri: item.localUri,
        name: item.filename,
        type: item.mimeType,
        size: item.bytesTotal,
      };

      const upload = new tus.Upload(file as unknown as Blob, {
        endpoint: tusEndpoint(),
        chunkSize: TUS_CHUNK_SIZE,
        // Keep creation POST separate from the first PATCH. Sending chunk data
        // during creation makes resume unreliable: if the POST succeeds but the
        // response is lost, the client restarts from offset 0 and the progress
        // bar jumps backwards.
        uploadDataDuringCreation: false,
        retryDelays: [0, 1000, 3000, 5000],
        // Chunked FS reads — default RN FileReader loads the whole file via XHR blob.
        fileReader: tusFileReader,
        metadata: {
          filename: item.filename,
          targetAlbumPath: item.targetAlbumPath,
        },
        headers: authHeaders(),
        uploadUrl: item.tusUploadUrl,
        onError: (err) => {
          const status =
            err instanceof tus.DetailedError && err.originalResponse
              ? err.originalResponse.getStatus()
              : undefined;
          console.warn('[upload] failed', { id: item.id, status, message: err.message });
          startingRef.current.delete(item.id);
          uploadsRef.current.delete(item.id);
          progressFlushAtRef.current.delete(item.id);
          setItems((prev) => markError(prev, item.id, extractErrorMessage(err)));
          queueMicrotask(() => pumpRef.current());
        },
        onProgress: (bytesUploaded, bytesTotal) => {
          const now = Date.now();
          const last = progressFlushAtRef.current.get(item.id) ?? 0;
          const isComplete = bytesTotal > 0 && bytesUploaded >= bytesTotal;
          if (!isComplete && now - last < PROGRESS_UI_MIN_INTERVAL_MS) return;
          progressFlushAtRef.current.set(item.id, now);
          setItems((prev) => markProgress(prev, item.id, bytesUploaded, bytesTotal));
        },
        onSuccess: () => {
          startingRef.current.delete(item.id);
          uploadsRef.current.delete(item.id);
          progressFlushAtRef.current.delete(item.id);
          setItems((prev) => markSuccess(prev, item.id));
          queueMicrotask(() => pumpRef.current());
        },
      });

      upload.findPreviousUploads().then((previous) => {
        if (previous.length > 0) {
          upload.resumeFromPreviousUpload(previous[0]);
        }
        uploadsRef.current.set(item.id, upload);
        startingRef.current.delete(item.id);
        if (upload.url) {
          setItems((prev) =>
            prev.map((row) =>
              row.id === item.id ? { ...row, tusUploadUrl: upload.url ?? row.tusUploadUrl } : row,
            ),
          );
        }
        upload.start();
      }).catch((err: unknown) => {
        startingRef.current.delete(item.id);
        uploadsRef.current.delete(item.id);
        progressFlushAtRef.current.delete(item.id);
        setItems((prev) =>
          markError(prev, item.id, err instanceof Error ? err.message : 'Failed to start upload'),
        );
        queueMicrotask(() => pumpRef.current());
      });
    },
    [accessToken, user],
  );

  const pump = useCallback(() => {
    if (!user || !accessToken || globalPausedRef.current) return;
    const ids = nextItemsToStart(itemsRef.current, {
      globalPaused: globalPausedRef.current,
      maxConcurrent: DEFAULT_MAX_CONCURRENT,
    });
    for (const id of ids) {
      const item = itemsRef.current.find((row) => row.id === id);
      if (item) startUpload(item);
    }
  }, [accessToken, startUpload, user]);

  useEffect(() => {
    pumpRef.current = pump;
  }, [pump]);

  // Pump on session/ready/pause — enqueue/status paths already call pumpRef explicitly.
  // Do not depend on `items` (progress ticks would re-enter pump constantly).
  useEffect(() => {
    if (ready && user && accessToken) {
      queueMicrotask(() => pumpRef.current());
    }
  }, [ready, user, accessToken, globalPaused]);

  const enqueue = useCallback(
    (files: LocalMediaFile[], explicitTarget?: string) => {
      const target = explicitTarget ?? targetAlbumPath;
      if (!target || files.length === 0) return;
      setItems((prev) => enqueueFiles(prev, files, target));
      queueMicrotask(() => pumpRef.current());
    },
    [targetAlbumPath],
  );

  const pauseItem = useCallback((id: string) => {
    const upload = uploadsRef.current.get(id);
    upload?.abort();
    uploadsRef.current.delete(id);
    progressFlushAtRef.current.delete(id);
    setItems((prev) => markPaused(prev, id));
    queueMicrotask(() => pumpRef.current());
  }, []);

  const resumeItem = useCallback((id: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id && item.status === 'paused'
          ? { ...item, status: 'pending' as const, updatedAt: Date.now() }
          : item,
      ),
    );
    queueMicrotask(() => pumpRef.current());
  }, []);

  const retry = useCallback((id: string) => {
    setItems((prev) => retryItem(prev, id));
    queueMicrotask(() => pumpRef.current());
  }, []);

  const cancel = useCallback((id: string) => {
    const upload = uploadsRef.current.get(id);
    upload?.abort(true);
    uploadsRef.current.delete(id);
    progressFlushAtRef.current.delete(id);
    setItems((prev) => prev.filter((item) => item.id !== id));
    queueMicrotask(() => pumpRef.current());
  }, []);

  const pauseAll = useCallback(() => {
    setGlobalPaused(true);
    for (const [id, upload] of uploadsRef.current) {
      upload.abort();
      progressFlushAtRef.current.delete(id);
      setItems((prev) => markPaused(prev, id));
    }
    uploadsRef.current.clear();
  }, []);

  const resumeAll = useCallback(() => {
    setGlobalPaused(false);
    setItems((prev) =>
      prev.map((item) =>
        item.status === 'paused'
          ? { ...item, status: 'pending' as const, updatedAt: Date.now() }
          : item,
      ),
    );
    queueMicrotask(() => pumpRef.current());
  }, []);

  const clearFinished = useCallback(() => {
    setItems((prev) =>
      prev.filter(
        (item) =>
          item.status === 'pending' ||
          item.status === 'uploading' ||
          item.status === 'paused' ||
          item.status === 'error',
      ),
    );
  }, []);

  const value = useMemo(
    () => ({
      items,
      globalPaused,
      ready,
      enqueue,
      pauseItem,
      resumeItem,
      retry,
      cancel,
      pauseAll,
      resumeAll,
      clearFinished,
    }),
    [
      items,
      globalPaused,
      ready,
      enqueue,
      pauseItem,
      resumeItem,
      retry,
      cancel,
      pauseAll,
      resumeAll,
      clearFinished,
    ],
  );

  return <UploadContext.Provider value={value}>{children}</UploadContext.Provider>;
}

export function useUploadQueue(): UploadContextValue {
  const ctx = useContext(UploadContext);
  if (!ctx) throw new Error('useUploadQueue must be used within UploadProvider');
  return ctx;
}
