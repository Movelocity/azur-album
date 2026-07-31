import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as tus from 'tus-js-client';
import {
  Alert,
  Box,
  Button,
  FormControl,
  InputLabel,
  LinearProgress,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import {
  CloudUpload as UploadIcon,
  CheckCircle as SuccessIcon,
  Error as ErrorIcon,
} from '@mui/icons-material';
import { useAuth } from '@/contexts/AuthContext';
import { apiRequest, ApiError, type Asset } from '@/services/api';
import type { Album } from '@/pages/AlbumList';

interface UploadFile {
  id: string;
  file: File;
  upload?: tus.Upload;
  progress: number;
  bytesUploaded: number;
  bytesTotal: number;
  speed: number;
  eta: number;
  status: 'pending' | 'uploading' | 'success' | 'error';
  error?: string;
  startTime: number;
  lastUpdateTime: number;
  lastBytesUploaded: number;
}

interface FileUploadProps {
  preSelectedAlbumId?: string;
  onComplete?: () => void;
  onAssetCreated?: (asset: Asset) => void;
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
  if (!Number.isFinite(seconds) || seconds <= 0) return '-';
  if (seconds < 60) return `${Math.ceil(seconds)}s`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return `${hours}h ${remainingMinutes}m`;
}

function extractErrorMessage(err: Error | tus.DetailedError): string {
  if (err instanceof tus.DetailedError && err.originalResponse) {
    const body = err.originalResponse.getBody();
    if (body) return body;
  }
  return err.message;
}

export function FileUpload({ preSelectedAlbumId, onComplete, onAssetCreated }: FileUploadProps): React.JSX.Element {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const completionFiredRef = useRef(false);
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
        const message = err instanceof ApiError ? err.message : '加载相册失败';
        setAlbumError(message);
      } finally {
        setIsLoadingAlbums(false);
      }
    };
    void loadAlbums();
  }, [preSelectedAlbumId]);

  const activeUploads = useMemo(() => uploads.filter((u) => u.status === 'uploading').length, [uploads]);

  const allFinished = useMemo(
    () => uploads.length > 0 && uploads.every((u) => u.status === 'success' || u.status === 'error'),
    [uploads],
  );

  const allSucceeded = useMemo(
    () => uploads.length > 0 && uploads.every((u) => u.status === 'success'),
    [uploads],
  );

  useEffect(() => {
    if (allSucceeded && uploads.length > 0 && !completionFiredRef.current) {
      completionFiredRef.current = true;
      setSnackbar({ open: true, message: `成功上传 ${uploads.length} 个文件` });
      onComplete?.();
    }
  }, [allSucceeded, uploads.length, onComplete]);

  const updateUpload = useCallback((id: string, updates: Partial<UploadFile>) => {
    setUploads((prev) => prev.map((u) => (u.id === id ? { ...u, ...updates } : u)));
  }, []);

  const startUpload = useCallback(
    (uploadFile: UploadFile) => {
      if (!user || !targetAlbumPath) return;

      const upload = new tus.Upload(uploadFile.file, {
        endpoint: '/files/',
        retryDelays: [0, 1000, 3000, 5000],
        metadata: {
          filename: uploadFile.file.name,
          targetAlbumPath,
        },
        onError: (err) => {
          updateUpload(uploadFile.id, {
            status: 'error',
            error: extractErrorMessage(err),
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
        onSuccess: (payload) => {
          updateUpload(uploadFile.id, {
            status: 'success',
            progress: 100,
            bytesUploaded: uploadFile.bytesTotal,
            speed: 0,
            eta: 0,
          });

          try {
            const body = payload.lastResponse.getBody();
            const parsed = JSON.parse(body) as { success: boolean; data: Asset };
            if (parsed.success && parsed.data) {
              onAssetCreated?.(parsed.data);
            }
          } catch {
            // Ignore parse failures; the upload itself succeeded.
          }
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
    [targetAlbumPath, updateUpload, user],
  );

  const addFiles = useCallback(
    (files: FileList | null) => {
      if (!files || files.length === 0) return;
      // New batch of files: reset the completion guard so onComplete can fire again.
      completionFiredRef.current = false;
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
    [startUpload],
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
        <InputLabel id="target-album-label">目标相册</InputLabel>
        <Select
          labelId="target-album-label"
          value={targetAlbumPath}
          label="目标相册"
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
        <Alert severity="error" variant="outlined">
          {albumError}
        </Alert>
      )}

      {isMobile ? (
        <Button
          variant="contained"
          size="large"
          fullWidth
          startIcon={<UploadIcon />}
          onClick={() => fileInputRef.current?.click()}
          disabled={!targetAlbumPath || isLoadingAlbums}
          sx={{ py: 1.5 }}
        >
          选择文件
        </Button>
      ) : (
        <Paper
          variant="outlined"
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          sx={{
            p: { xs: 3, md: 6 },
            textAlign: 'center',
            borderStyle: 'dashed',
            borderWidth: 2,
            borderRadius: 1,
            backgroundColor: isDragging ? 'action.hover' : 'background.paper',
            borderColor: isDragging ? 'primary.main' : 'divider',
            cursor: 'pointer',
            transition: 'background-color 0.2s ease, border-color 0.2s ease',
            '&:hover': {
              backgroundColor: 'action.hover',
              borderColor: 'primary.main',
            },
          }}
        >
          <UploadIcon sx={{ fontSize: 56, color: 'primary.main', mb: 1 }} />
          <Typography variant="h6" gutterBottom>
            拖拽文件到此处
          </Typography>
          <Typography variant="body2" color="text.secondary" gutterBottom>
            或点击选择文件
          </Typography>
          <Button
            variant="contained"
            onClick={(e) => {
              e.stopPropagation();
              fileInputRef.current?.click();
            }}
            disabled={!targetAlbumPath || isLoadingAlbums}
            sx={{ mt: 1 }}
          >
            选择文件
          </Button>
        </Paper>
      )}

      <input
        ref={fileInputRef}
        type="file"
        multiple
        style={{ display: 'none' }}
        onChange={handleFileInputChange}
      />

      {uploads.length > 0 && (
        <Stack spacing={2}>
          {uploads.map((upload) => (
            <Paper
              key={upload.id}
              variant="outlined"
              sx={{
                p: 2,
                borderRadius: 1,
                borderLeftWidth: 4,
                borderLeftStyle: 'solid',
                borderLeftColor:
                  upload.status === 'success'
                    ? 'success.main'
                    : upload.status === 'error'
                      ? 'error.main'
                      : 'primary.main',
              }}
            >
              <Box
                sx={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  mb: 1,
                  gap: 1,
                }}
              >
                <Typography variant="body1" noWrap sx={{ maxWidth: '70%', fontWeight: 500 }}>
                  {upload.file.name}
                </Typography>
                <Stack direction="row" spacing={0.5} alignItems="center">
                  {upload.status === 'success' && <SuccessIcon color="success" fontSize="small" />}
                  {upload.status === 'error' && <ErrorIcon color="error" fontSize="small" />}
                  <Typography variant="caption" color="text.secondary" fontWeight={600}>
                    {upload.status === 'success' && '完成'}
                    {upload.status === 'error' && '失败'}
                    {upload.status === 'uploading' && `${Math.round(upload.progress)}%`}
                    {upload.status === 'pending' && '等待中'}
                  </Typography>
                </Stack>
              </Box>
              <LinearProgress
                variant="determinate"
                value={upload.progress}
                color={upload.status === 'error' ? 'error' : upload.status === 'success' ? 'success' : 'primary'}
                sx={{ mb: 1, height: 8, borderRadius: '6px' }}
              />
              <Box
                sx={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 1,
                }}
              >
                <Typography variant="caption" color="text.secondary">
                  {formatSpeed(upload.speed)} · 剩余 {formatEta(upload.eta)}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {(upload.bytesUploaded / (1024 * 1024)).toFixed(2)} /{' '}
                  {(upload.bytesTotal / (1024 * 1024)).toFixed(2)} MB
                </Typography>
              </Box>
              {upload.error && (
                <Typography variant="caption" color="error" display="block" sx={{ mt: 1 }}>
                  {upload.error}
                </Typography>
              )}
            </Paper>
          ))}
        </Stack>
      )}

      {activeUploads === 0 && allFinished && uploads.some((u) => u.status === 'error') && (
        <Alert severity="error" variant="outlined">
          部分文件上传失败，请重新选择文件后重试。
        </Alert>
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
