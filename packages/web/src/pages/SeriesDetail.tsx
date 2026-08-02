import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Breadcrumbs,
  Button,
  CircularProgress,
  Fab,
  IconButton,
  Link,
  Paper,
  Typography,
  useTheme,
} from '@mui/material';
import {
  Add as AddIcon,
  ArrowBack as ArrowBackIcon,
  ChevronLeft as ChevronLeftIcon,
  ChevronRight as ChevronRightIcon,
  Photo as PhotoIcon,
  Upload as UploadIcon,
} from '@mui/icons-material';
import { apiRequest, ApiError, getDownloadUrl, type Album, type Asset } from '@/services/api';
import { useUploadQueue } from '@/hooks/useUploadQueue';
import { UploadProgressPanel } from '@/components/UploadProgressPanel';

function hasFileDrag(dataTransfer: DataTransfer): boolean {
  return Array.from(dataTransfer.types).includes('Files');
}

export function SeriesDetail(): React.JSX.Element {
  const { parentId, childId } = useParams<{ parentId: string; childId: string }>();
  const navigate = useNavigate();
  const theme = useTheme();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragCounterRef = useRef(0);

  const [parentAlbum, setParentAlbum] = useState<Album | null>(null);
  const [series, setSeries] = useState<Album | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [pageIndex, setPageIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleAssetCreated = useCallback((asset: Asset) => {
    setAssets((prev) => {
      if (prev.some((a) => a.id === asset.id)) {
        return prev;
      }
      return [...prev, asset].sort((a, b) =>
        a.filename.localeCompare(b.filename, undefined, { numeric: true })
      );
    });
  }, []);

  const uploadQueue = useUploadQueue({
    targetAlbumPath: series?.relativePath ?? '',
    onAssetCreated: handleAssetCreated,
  });

  const sortedAssets = useMemo(
    () => [...assets].sort((a, b) => a.filename.localeCompare(b.filename, undefined, { numeric: true })),
    [assets]
  );

  const imageAssets = useMemo(
    () => sortedAssets.filter((asset) => asset.mimeType.startsWith('image/')),
    [sortedAssets]
  );

  const currentAsset = imageAssets[pageIndex] ?? null;

  const fetchData = useCallback(async () => {
    if (!parentId || !childId) {
      setError('缺少相册或作品集 ID');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const [parentData, seriesData, assetsData] = await Promise.all([
        apiRequest<Album>('GET', `/albums/${parentId}`),
        apiRequest<Album>('GET', `/albums/${childId}`),
        apiRequest<Asset[]>('GET', `/albums/${childId}/assets?tags=true`),
      ]);

      if (seriesData.parentId !== parentId) {
        setError('作品集不属于该相册');
        return;
      }

      setParentAlbum(parentData);
      setSeries(seriesData);
      setAssets(assetsData);
      setPageIndex(0);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('加载作品集失败，请稍后重试。');
      }
    } finally {
      setIsLoading(false);
    }
  }, [parentId, childId]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (imageAssets.length === 0) {
      setPageIndex(0);
      return;
    }
    setPageIndex((prev) => Math.min(prev, imageAssets.length - 1));
  }, [imageAssets.length]);

  const goPrev = useCallback(() => {
    setPageIndex((prev) => Math.max(0, prev - 1));
  }, []);

  const goNext = useCallback(() => {
    setPageIndex((prev) => Math.min(imageAssets.length - 1, prev + 1));
  }, [imageAssets.length]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') {
        goPrev();
      } else if (event.key === 'ArrowRight') {
        goNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goPrev, goNext]);

  const handleDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    if (!hasFileDrag(e.dataTransfer)) return;
    dragCounterRef.current += 1;
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current -= 1;
    if (dragCounterRef.current <= 0) {
      dragCounterRef.current = 0;
      setIsDragging(false);
    }
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      dragCounterRef.current = 0;
      setIsDragging(false);
      if (e.dataTransfer.files.length > 0) {
        uploadQueue.addFiles(e.dataTransfer.files);
      }
    },
    [uploadQueue]
  );

  const handleFileInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      uploadQueue.addFiles(e.target.files);
      e.target.value = '';
    },
    [uploadQueue]
  );

  const handleCloseUploadPanel = useCallback(() => {
    uploadQueue.clearFinished();
  }, [uploadQueue.clearFinished]);

  if (isLoading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh' }}>
        <CircularProgress aria-label="loading series" />
      </Box>
    );
  }

  if (error || !series || !parentAlbum) {
    return (
      <Alert severity="error" sx={{ mt: 2 }}>
        {error ?? '作品集不存在'}
        <Button
          component={RouterLink}
          to={parentId ? `/albums/${parentId}` : '/albums'}
          startIcon={<ArrowBackIcon />}
          sx={{ ml: 2 }}
        >
          返回相册
        </Button>
      </Alert>
    );
  }

  return (
    <Box
      sx={{ position: 'relative', minHeight: '60vh' }}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {isDragging && (
        <Box
          sx={{
            position: 'fixed',
            inset: 0,
            zIndex: theme.zIndex.modal,
            bgcolor: 'rgba(25, 118, 210, 0.08)',
            border: '3px dashed',
            borderColor: 'primary.main',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <Box sx={{ textAlign: 'center' }}>
            <UploadIcon sx={{ fontSize: 64, color: 'primary.main', mb: 2 }} />
            <Typography variant="h5" color="primary.main" fontWeight={600}>
              释放以上传到作品集
            </Typography>
          </Box>
        </Box>
      )}

      <Breadcrumbs aria-label="breadcrumb" sx={{ mb: 1 }}>
        <Link component={RouterLink} to="/albums" underline="hover" color="inherit">
          相册
        </Link>
        <Link component={RouterLink} to={`/albums/${parentId}`} underline="hover" color="inherit">
          {parentAlbum.name}
        </Link>
        <Typography color="text.primary" fontWeight={600}>
          {series.name}
        </Typography>
      </Breadcrumbs>

      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2, flexWrap: 'wrap' }}>
        <Button component={RouterLink} to={`/albums/${parentId}`} startIcon={<ArrowBackIcon />}>
          返回相册
        </Button>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => fileInputRef.current?.click()}>
          添加图片
        </Button>
        <Typography variant="body2" color="text.secondary">
          {imageAssets.length} 张图片
        </Typography>
      </Box>

      {imageAssets.length === 0 ? (
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 320,
            textAlign: 'center',
          }}
        >
          <PhotoIcon sx={{ fontSize: 64, color: 'action.disabled', mb: 2 }} />
          <Typography variant="h6" color="text.secondary" gutterBottom>
            作品集内还没有图片
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            拖拽图片到页面，或点击添加图片
          </Typography>
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => fileInputRef.current?.click()}>
            添加图片
          </Button>
        </Box>
      ) : (
        <>
          <Paper
            sx={{
              position: 'relative',
              bgcolor: 'grey.100',
              borderRadius: 1,
              overflow: 'hidden',
              minHeight: 420,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <IconButton
              aria-label="上一张"
              onClick={goPrev}
              disabled={pageIndex <= 0}
              sx={{
                position: 'absolute',
                left: 8,
                top: '50%',
                transform: 'translateY(-50%)',
                bgcolor: 'rgba(255,255,255,0.85)',
              }}
            >
              <ChevronLeftIcon />
            </IconButton>

            {currentAsset && (
              <Box
                component="img"
                src={getDownloadUrl(currentAsset.id)}
                alt={currentAsset.filename}
                onClick={() => navigate(`/albums/${childId}/photo/${currentAsset.id}`)}
                sx={{
                  maxWidth: '100%',
                  maxHeight: '75vh',
                  objectFit: 'contain',
                  cursor: 'pointer',
                }}
              />
            )}

            <IconButton
              aria-label="下一张"
              onClick={goNext}
              disabled={pageIndex >= imageAssets.length - 1}
              sx={{
                position: 'absolute',
                right: 8,
                top: '50%',
                transform: 'translateY(-50%)',
                bgcolor: 'rgba(255,255,255,0.85)',
              }}
            >
              <ChevronRightIcon />
            </IconButton>
          </Paper>

          <Box
            sx={{
              mt: 2,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 1,
            }}
          >
            <Typography variant="body2" color="text.secondary">
              {pageIndex + 1} / {imageAssets.length} · {currentAsset?.filename}
            </Typography>
            {currentAsset && (
              <Button
                size="small"
                variant="outlined"
                onClick={() => navigate(`/albums/${childId}/photo/${currentAsset.id}`)}
              >
                查看详情
              </Button>
            )}
          </Box>
        </>
      )}

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleFileInputChange}
      />

      <Fab
        color="primary"
        aria-label="upload images"
        onClick={() => fileInputRef.current?.click()}
        sx={{
          position: 'fixed',
          bottom: uploadQueue.uploads.length > 0 ? { xs: 160, md: 120 } : { xs: 88, md: 32 },
          right: { xs: 16, md: 32 },
          zIndex: theme.zIndex.speedDial,
        }}
      >
        <AddIcon />
      </Fab>

      <UploadProgressPanel
        uploads={uploadQueue.uploads}
        globalPaused={uploadQueue.globalPaused}
        onPauseAll={uploadQueue.pauseAll}
        onResumeAll={uploadQueue.resumeAll}
        onPause={uploadQueue.pauseUpload}
        onResume={uploadQueue.resumeUpload}
        onCancel={uploadQueue.cancelUpload}
        onClose={handleCloseUploadPanel}
        allFinished={uploadQueue.stats.allFinished}
      />
    </Box>
  );
}
