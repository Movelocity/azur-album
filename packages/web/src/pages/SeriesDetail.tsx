import { useCallback, useEffect, useRef, useState } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Breadcrumbs,
  Button,
  CircularProgress,
  Fab,
  Link,
  Pagination,
  Typography,
  useTheme,
} from '@mui/material';
import {
  Add as AddIcon,
  ArrowBack as ArrowBackIcon,
  Photo as PhotoIcon,
  Upload as UploadIcon,
} from '@mui/icons-material';
import {
  apiRequest,
  ApiError,
  getThumbnailUrl,
  listAlbumAssets,
  type Album,
  type Asset,
} from '@/services/api';
import { useUploadQueue } from '@/hooks/useUploadQueue';
import { UploadProgressPanel } from '@/components/UploadProgressPanel';
import { breadcrumbCurrentSx, breadcrumbLinkSx, breadcrumbNavSx } from '@/components/breadcrumbStyles';
import { MediaLightbox } from '@/components/MediaLightbox';
import { VirtualAssetGrid } from '@/components/VirtualAssetGrid';

const PAGE_LIMIT = 60;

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
  const [assetTotal, setAssetTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isAssetsLoading, setIsAssetsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const pageCount = Math.max(1, Math.ceil(assetTotal / PAGE_LIMIT));

  const handleAssetCreated = useCallback((asset: Asset) => {
    if (!asset.mimeType.startsWith('image/')) {
      return;
    }
    setAssetTotal((prev) => prev + 1);
    setAssets((prev) => {
      if (prev.some((a) => a.id === asset.id)) {
        return prev;
      }
      return [...prev, asset]
        .sort((a, b) => a.filename.localeCompare(b.filename, undefined, { numeric: true }))
        .slice(0, PAGE_LIMIT);
    });
  }, []);

  const uploadQueue = useUploadQueue({
    targetAlbumPath: series?.relativePath ?? '',
    onAssetCreated: handleAssetCreated,
  });

  const fetchMeta = useCallback(async () => {
    if (!parentId || !childId) {
      setError('缺少相册或作品集 ID');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const [parentData, seriesData] = await Promise.all([
        apiRequest<Album>('GET', `/albums/${parentId}`),
        apiRequest<Album>('GET', `/albums/${childId}`),
      ]);

      if (seriesData.parentId !== parentId) {
        setError('作品集不属于该相册');
        return;
      }

      setParentAlbum(parentData);
      setSeries(seriesData);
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

  const fetchAssets = useCallback(async () => {
    if (!childId) return;

    setIsAssetsLoading(true);
    try {
      const result = await listAlbumAssets(childId, {
        tags: true,
        type: 'image',
        sort: 'name',
        page,
        limit: PAGE_LIMIT,
      });
      setAssets(result.items);
      setAssetTotal(result.total);
      setLightboxIndex(null);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('加载作品集图片失败，请稍后重试。');
      }
    } finally {
      setIsAssetsLoading(false);
    }
  }, [childId, page]);

  useEffect(() => {
    void fetchMeta();
  }, [fetchMeta]);

  useEffect(() => {
    void fetchAssets();
  }, [fetchAssets]);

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
      sx={{
        position: 'relative',
        minHeight: '60vh',
        display: 'flex',
        flexDirection: 'column',
      }}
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

      <Breadcrumbs aria-label="breadcrumb" sx={{ mb: 0.5, ...breadcrumbNavSx }}>
        <Link component={RouterLink} to="/albums" underline="hover" color="inherit" sx={breadcrumbLinkSx}>
          相册
        </Link>
        <Link component={RouterLink} to={`/albums/${parentId}`} underline="hover" color="inherit" sx={breadcrumbLinkSx}>
          {parentAlbum.name}
        </Link>
        <Typography color="text.primary" sx={breadcrumbCurrentSx}>
          {series.name}
        </Typography>
      </Breadcrumbs>

      {isAssetsLoading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
          <CircularProgress size={28} aria-label="loading series assets" />
        </Box>
      ) : assets.length === 0 ? (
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
          <Typography variant="body2" color="text.secondary">
            拖拽图片到页面，或点击右下角按钮添加
          </Typography>
        </Box>
      ) : (
        <>
          <VirtualAssetGrid
            items={assets}
            dense
            estimateRowHeight={200}
            getKey={(asset) => asset.id}
            renderItem={(asset, index) => (
              <Box
                onClick={() => setLightboxIndex(index)}
                sx={{
                  position: 'relative',
                  width: '100%',
                  aspectRatio: '3 / 4',
                  bgcolor: 'grey.200',
                  borderRadius: 0.5,
                  overflow: 'hidden',
                  cursor: 'pointer',
                  transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                  '&:hover': {
                    transform: 'scale(1.02)',
                    boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
                  },
                }}
              >
                <Box
                  component="img"
                  src={getThumbnailUrl(asset.id)}
                  alt={asset.filename}
                  loading="lazy"
                  sx={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    display: 'block',
                  }}
                />
              </Box>
            )}
          />
          {pageCount > 1 && (
            <Box sx={{ display: 'flex', justifyContent: 'center', mt: 3 }}>
              <Pagination
                count={pageCount}
                page={page}
                onChange={(_, value) => {
                  setPage(value);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                color="primary"
              />
            </Box>
          )}
        </>
      )}

      <Box
        component="footer"
        sx={{
          mt: 'auto',
          pt: 3,
          pb: 1,
          borderTop: 1,
          borderColor: 'divider',
          textAlign: 'center',
        }}
      >
        <Typography variant="caption" color="text.secondary">
          {assetTotal} 张图片
        </Typography>
      </Box>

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

      {lightboxIndex !== null && (
        <MediaLightbox
          assets={assets}
          currentIndex={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onChangeIndex={setLightboxIndex}
          onOpenInfo={(asset) => navigate(`/albums/${childId}/photo/${asset.id}`)}
        />
      )}
    </Box>
  );
}
