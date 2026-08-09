import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Breadcrumbs,
  Button,
  CircularProgress,
  Divider,
  Grid,
  Link,
  Paper,
  Typography,
} from '@mui/material';
import {
  ArrowBack as ArrowBackIcon,
  Delete as DeleteIcon,
  Download as DownloadIcon,
} from '@mui/icons-material';
import {
  apiRequest,
  ApiError,
  deleteAsset,
  getAsset,
  getDownloadUrl,
  triggerDownload,
  type Asset,
} from '@/services/api';
import { MediaLightbox } from '@/components/MediaLightbox';
import { TagManager } from '@/components/TagManager';
import { breadcrumbCurrentSx, breadcrumbLinkSx, breadcrumbNavSx } from '@/components/breadcrumbStyles';
import { formatBytes } from '@/utils/formatBytes';

export function PhotoDetail(): React.JSX.Element {
  const { albumId, assetId } = useParams<{ albumId: string; assetId: string }>();
  const navigate = useNavigate();

  const [asset, setAsset] = useState<Asset | null>(null);
  const [albumName, setAlbumName] = useState<string>('相册');
  const [parentAlbumId, setParentAlbumId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const fetchData = useCallback(async () => {
    if (!albumId || !assetId) {
      setError('缺少相册或图片 ID');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const [albumData, assetData] = await Promise.all([
        apiRequest<{ name: string; parentId?: string | null }>('GET', `/albums/${albumId}`).catch(
          () => ({ name: '相册', parentId: null })
        ),
        getAsset(assetId),
      ]);

      setAlbumName(albumData.name);
      setParentAlbumId(albumData.parentId ?? null);
      setAsset(assetData);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('加载图片详情失败，请稍后重试。');
      }
    } finally {
      setIsLoading(false);
    }
  }, [albumId, assetId]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const handleDownload = useCallback(() => {
    if (!asset) return;
    void triggerDownload(asset.id, asset.filename);
  }, [asset]);

  const handleDelete = useCallback(async () => {
    if (!asset) return;
    if (!window.confirm(`确定要删除图片 "${asset.filename}" 吗？此操作不可撤销。`)) {
      return;
    }
    try {
      await deleteAsset(asset.id);
      if (parentAlbumId) {
        navigate(`/albums/${parentAlbumId}/series/${albumId}`);
      } else {
        navigate(`/albums/${albumId}`);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('删除失败，请稍后重试。');
      }
    }
  }, [asset, albumId, parentAlbumId, navigate]);

  const dimensions = useMemo(() => {
    const width = asset?.metadata?.width;
    const height = asset?.metadata?.height;
    return width && height ? `${width} × ${height}` : undefined;
  }, [asset]);

  const backTarget = parentAlbumId
    ? `/albums/${parentAlbumId}/series/${albumId}`
    : `/albums/${albumId}`;

  const backLabel = parentAlbumId ? '返回作品集' : '返回相册';

  if (isLoading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh' }}>
        <CircularProgress aria-label="loading photo" />
      </Box>
    );
  }

  if (error || !asset) {
    return (
      <Alert severity="error" sx={{ mt: 2 }}>
        {error ?? '图片不存在'}
        <Button component={RouterLink} to={backTarget} startIcon={<ArrowBackIcon />} sx={{ ml: 2 }}>
          {backLabel}
        </Button>
      </Alert>
    );
  }

  const isImage = asset.mimeType.startsWith('image/');

  return (
    <Box>
      <Breadcrumbs aria-label="breadcrumb" sx={{ mb: 1, ...breadcrumbNavSx }}>
        <Link component={RouterLink} to="/albums" underline="hover" color="inherit" sx={breadcrumbLinkSx}>
          相册
        </Link>
        {parentAlbumId ? (
          <>
            <Link component={RouterLink} to={`/albums/${parentAlbumId}`} underline="hover" color="inherit" sx={breadcrumbLinkSx}>
              父相册
            </Link>
            <Link component={RouterLink} to={backTarget} underline="hover" color="inherit" sx={breadcrumbLinkSx}>
              {albumName}
            </Link>
          </>
        ) : (
          <Link component={RouterLink} to={`/albums/${albumId}`} underline="hover" color="inherit" sx={breadcrumbLinkSx}>
            {albumName}
          </Link>
        )}
        <Typography color="text.primary" noWrap sx={breadcrumbCurrentSx}>
          {asset.filename}
        </Typography>
      </Breadcrumbs>

      {!isImage && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          该资源不是图片。
        </Alert>
      )}

      <Grid container spacing={3}>
        <Grid item xs={12} md={8}>
          <Paper
            sx={{
              bgcolor: 'action.hover',
              borderRadius: 1,
              overflow: 'hidden',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: 360,
              cursor: isImage ? 'zoom-in' : 'default',
            }}
            onClick={() => {
              if (isImage) setLightboxOpen(true);
            }}
            role={isImage ? 'button' : undefined}
            aria-label={isImage ? '全屏预览' : undefined}
            tabIndex={isImage ? 0 : undefined}
            onKeyDown={(e) => {
              if (!isImage) return;
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setLightboxOpen(true);
              }
            }}
          >
            <Box
              component="img"
              src={getDownloadUrl(asset.id)}
              alt={asset.filename}
              sx={{
                maxWidth: '100%',
                maxHeight: '75vh',
                objectFit: 'contain',
                pointerEvents: 'none',
              }}
            />
          </Paper>
        </Grid>

        <Grid item xs={12} md={4}>
          <Paper sx={{ p: 3, borderRadius: 1 }}>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, mb: 2 }}>
              <Typography variant="body2" color="text.secondary">
                大小：{formatBytes(asset.fileSize)}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                上传时间：{new Date(asset.createdAt).toLocaleString('zh-CN')}
              </Typography>
              {dimensions && (
                <Typography variant="body2" color="text.secondary">
                  分辨率：{dimensions}
                </Typography>
              )}
            </Box>

            <Divider sx={{ my: 2 }} />

            <Box sx={{ mb: 2 }}>
              <TagManager
                assetId={asset.id}
                tags={asset.tags ?? []}
                onChange={(tags) => {
                  setAsset((prev) => (prev ? { ...prev, tags } : prev));
                }}
              />
            </Box>

            <Divider sx={{ my: 2 }} />

            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              <Button variant="contained" startIcon={<DownloadIcon />} onClick={() => void handleDownload()}>
                下载
              </Button>
              <Button
                variant="outlined"
                color="error"
                startIcon={<DeleteIcon />}
                onClick={() => void handleDelete()}
              >
                删除
              </Button>
            </Box>
          </Paper>
        </Grid>
      </Grid>

      {lightboxOpen && isImage && (
        <MediaLightbox
          assets={[asset]}
          currentIndex={0}
          onClose={() => setLightboxOpen(false)}
          onChangeIndex={() => undefined}
        />
      )}
    </Box>
  );
}
