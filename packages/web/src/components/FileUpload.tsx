import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as tus from 'tus-js-client';
import {
  Box,
  Button,
  FormControl,
  InputLabel,
  LinearProgress,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Typography,
} from '@mui/material';
import { useAuth } from '@/contexts/AuthContext';
import { apiRequest, ApiError } from '@/services/api';
import type { Album } from '@/pages/AlbumList';

interface UploadFile {
  id: string;
  file: File;
  upload?: tus.Upload;
  progress: number;
  bytesUploaded: number;
  bytesTotal: number;
  speed: number; // bytes per second
  eta: number; // seconds
  status: 'pending' | 'uploading' | 'success' | 'error';
  error?: string;
  startTime: number;
  lastUpdateTime: number;
  lastBytesUploaded: number;
}

interface FileUploadProps {
  preSelectedAlbumId?: string;
  onComplete?: () => void;
}

interface AlbumNode extends Album {
  children: AlbumNode[];
}

function flattenAlbums(nodes: AlbumNode[]): Album[] {
  const result: Album[] = [];
  for (const node of nodes) {
    result.push(node);
    if (node.children && node.children.length > 0) {
      result.push(...flattenAlbums(node.children));
    }
  }
  return result;
}

function formatSpeed(bytesPerSecond: number): string {
  if (bytesPerSecond <= 0) return '-';
  if (bytesPerSecond < 1024) return `${bytesPerSecond.toFixed(0)} B/s`;
  if (bytesPerSecond < 1024 * 1024) return `${(bytesPerSecond / 1024).toFixed(1)} KB/s`;
  return `${(bytesPerSecond / (1024 * 1024)).toFixed(1)} MB/s`;
}

function formatEta(seconds: number): string {
  if (!isFinite(seconds) || seconds <= 0) return '-';
  if (seconds < 60) return `${Math.ceil(seconds)}s`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return `${hours}h ${remainingMinutes}m`;
}

export function FileUpload({ preSelectedAlbumId, onComplete }: FileUploadProps): React.JSX.Element {
  const { user, accessToken } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [targetAlbumPath, setTargetAlbumPath] = useState<string>('');
  const [uploads, setUploads] = useState<UploadFile[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isLoadingAlbums, setIsLoadingAlbums] = useState(true);
  const [albumError, setAlbumError] = useState<string | null>(null);
  const [snackbar, setSnackbar] = useState<{ open: boolean; message: string }>({
    open: false,
    message: '',
  });

  useEffect(() => {
    const loadAlbums = async () => {
      setIsLoadingAlbums(true);
      setAlbumError(null);
      try {
        const tree = await apiRequest<AlbumNode[]>('GET', '/albums');
        const flat = flattenAlbums(tree);
        setAlbums(flat);
        const preselected = flat.find((a) => a.id === preSelectedAlbumId);
        if (preselected) {
          setTargetAlbumPath(preselected.relativePath);
        } else if (flat.length > 0) {
          setTargetAlbumPath(flat[0].relativePath);
        }
      } catch (err) {
        const message = err instanceof ApiError ? err.message : 'Failed to load albums';
        setAlbumError(message);
      } finally {
        setIsLoadingAlbums(false);
      }
    };
    void loadAlbums();
  }, [preSelectedAlbumId]);

  const activeUploads = useMemo(
    () => uploads.filter((u) => u.status === 'uploading').length,
    [uploads]
  );

  const allFinished = useMemo(
    () => uploads.length > 0 && uploads.every((u) => u.status === 'success' || u.status === 'error'),
    [uploads]
  );

  const allSucceeded = useMemo(
    () => uploads.length > 0 && uploads.every((u) => u.status === 'success'),
    [uploads]
  );

  useEffect(() => {
    if (allSucceeded && uploads.length > 0) {
      setSnackbar({ open: true, message: `Uploaded ${uploads.length} file(s) successfully` });
      onComplete?.();
    }
  }, [allSucceeded, uploads.length, onComplete]);

  const updateUpload = useCallback((id: string, updates: Partial<UploadFile>) => {
    setUploads((prev) => prev.map((u) => (u.id === id ? { ...u, ...updates } : u)));
  }, []);

  const startUpload = useCallback(
    (uploadFile: UploadFile) => {
      if (!user || !accessToken || !targetAlbumPath) return;

      const upload = new tus.Upload(uploadFile.file, {
        endpoint: '/files/',
        retryDelays: [0, 1000, 3000, 5000],
        metadata: {
          filename: uploadFile.file.name,
          userId: user.id,
          targetAlbumPath,
        },
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        onError: (err) => {
          updateUpload(uploadFile.id, {
            status: 'error',
            error: err.message,
          });
        },
        onProgress: (bytesUploaded, bytesTotal) => {
          const now = Date.now();
          const timeDelta = (now - uploadFile.lastUpdateTime) / 1000;
          const byteDelta = bytesUploaded - uploadFile.lastBytesUploaded;
          let speed = 0;
          if (timeDelta > 0) {
            speed = byteDelta / timeDelta;
          }
          const remaining = bytesTotal - bytesUploaded;
          const eta = speed > 0 ? remaining / speed : 0;

          updateUpload(uploadFile.id, {
            progress: bytesTotal > 0 ? (bytesUploaded / bytesTotal) * 100 : 0,
            bytesUploaded,
            bytesTotal,
            speed,
            eta,
            lastUpdateTime: now,
            lastBytesUploaded: bytesUploaded,
          });
        },
        onSuccess: () => {
          updateUpload(uploadFile.id, {
            status: 'success',
            progress: 100,
            bytesUploaded: uploadFile.bytesTotal,
            speed: 0,
            eta: 0,
          });
        },
      });

      upload.start();
      updateUpload(uploadFile.id, {
        upload,
        status: 'uploading',
        startTime: Date.now(),
        lastUpdateTime: Date.now(),
        lastBytesUploaded: 0,
      });
    },
    [accessToken, targetAlbumPath, updateUpload, user]
  );

  const addFiles = useCallback(
    (files: FileList | null) => {
      if (!files || files.length === 0) return;
      const newUploads: UploadFile[] = Array.from(files).map((file) => ({
        id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        file,
        progress: 0,
        bytesUploaded: 0,
        bytesTotal: file.size,
        speed: 0,
        eta: 0,
        status: 'pending',
        startTime: Date.now(),
        lastUpdateTime: Date.now(),
        lastBytesUploaded: 0,
      }));
      setUploads((prev) => [...prev, ...newUploads]);
      for (const uploadFile of newUploads) {
        startUpload(uploadFile);
      }
    },
    [startUpload]
  );

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    addFiles(e.dataTransfer.files);
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    addFiles(e.target.files);
    e.target.value = '';
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <FormControl fullWidth disabled={isLoadingAlbums}>
        <InputLabel id="target-album-label">Target Album</InputLabel>
        <Select
          labelId="target-album-label"
          value={targetAlbumPath}
          label="Target Album"
          onChange={(e) => setTargetAlbumPath(e.target.value)}
        >
          {albums.map((album) => (
            <MenuItem key={album.id} value={album.relativePath}>
              {album.relativePath}
            </MenuItem>
          ))}
        </Select>
      </FormControl>

      {albumError && (
        <Typography color="error" variant="body2">
          {albumError}
        </Typography>
      )}

      <Paper
        variant="outlined"
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        sx={{
          p: 4,
          textAlign: 'center',
          borderStyle: 'dashed',
          borderWidth: 2,
          backgroundColor: isDragging ? 'action.hover' : 'background.paper',
          borderColor: isDragging ? 'primary.main' : 'divider',
        }}
      >
        <Typography variant="h6" gutterBottom>
          Drag & drop files here
        </Typography>
        <Typography variant="body2" color="text.secondary" gutterBottom>
          or
        </Typography>
        <Button
          variant="contained"
          onClick={() => fileInputRef.current?.click()}
          disabled={!targetAlbumPath || isLoadingAlbums}
        >
          Select Files
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          style={{ display: 'none' }}
          onChange={handleFileInputChange}
        />
      </Paper>

      {uploads.length > 0 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {uploads.map((upload) => (
            <Paper key={upload.id} variant="outlined" sx={{ p: 2 }}>
              <Box
                sx={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  mb: 1,
                }}
              >
                <Typography variant="body1" noWrap sx={{ maxWidth: '60%' }}>
                  {upload.file.name}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {upload.status === 'success' && 'Done'}
                  {upload.status === 'error' && 'Failed'}
                  {upload.status === 'uploading' && `${Math.round(upload.progress)}%`}
                  {upload.status === 'pending' && 'Pending'}
                </Typography>
              </Box>
              <LinearProgress
                variant="determinate"
                value={upload.progress}
                color={upload.status === 'error' ? 'error' : 'primary'}
                sx={{ mb: 1 }}
              />
              <Box
                sx={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <Typography variant="caption" color="text.secondary">
                  {formatSpeed(upload.speed)} · ETA {formatEta(upload.eta)}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {(upload.bytesUploaded / (1024 * 1024)).toFixed(2)} /{' '}
                  {(upload.bytesTotal / (1024 * 1024)).toFixed(2)} MB
                </Typography>
              </Box>
              {upload.error && (
                <Typography variant="caption" color="error">
                  {upload.error}
                </Typography>
              )}
            </Paper>
          ))}
        </Box>
      )}

      {activeUploads === 0 && allFinished && uploads.some((u) => u.status === 'error') && (
        <Typography color="error" variant="body2">
          Some uploads failed. You can try again by reselecting the files.
        </Typography>
      )}

      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}
        message={snackbar.message}
      />
    </Box>
  );
}
