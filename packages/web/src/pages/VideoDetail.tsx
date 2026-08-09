import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  MovieFilter as MovieFilterIcon,
} from '@mui/icons-material';
import {
  apiRequest,
  ApiError,
  deleteAsset,
  getAsset,
  getDownloadUrl,
  getKeyframeImageUrl,
  getKeyframes,
  triggerDownload,
  type Asset,
} from '@/services/api';
import { TagChip } from '@/components/TagChip';
import { breadcrumbCurrentSx, breadcrumbLinkSx, breadcrumbNavSx } from '@/components/breadcrumbStyles';
import { KeyframeTimeline, type KeyframeTimelineKeyframe } from '@/components/KeyframeTimeline';
import { KeyframeGenerateDialog } from '@/components/KeyframeGenerateDialog';
import { formatBytes } from '@/utils/formatBytes';

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSeconds = Math.floor(seconds);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function VideoDetail(): React.JSX.Element {
  const { albumId, assetId } = useParams<{ albumId: string; assetId: string }>();
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);

  const [asset, setAsset] = useState<Asset | null>(null);
  const [albumName, setAlbumName] = useState<string>('相册');
  const [parentAlbumId, setParentAlbumId] = useState<string | null>(null);
  const [parentAlbumName, setParentAlbumName] = useState<string | null>(null);
  const [keyframes, setKeyframes] = useState<KeyframeTimelineKeyframe[]>([]);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [awaitingKeyframes, setAwaitingKeyframes] = useState(false);

  const refreshKeyframes = useCallback(async () => {
    if (!assetId) return;
    try {
      const keyframeData = await getKeyframes(assetId);
      setDuration(keyframeData.duration);
      setKeyframes(
        keyframeData.keyframes.map((kf) => ({
          timestamp: kf.selectedFrameTime,
          thumbnailUrl: getKeyframeImageUrl(assetId, kf.intervalIndex),
        })),
      );
      if (keyframeData.keyframes.length > 0) {
        setAwaitingKeyframes(false);
      }
    } catch {
      // Keep existing keyframes on transient refresh errors.
    }
  }, [assetId]);

  const fetchData = useCallback(async () => {
    if (!albumId || !assetId) {
      setError('缺少相册或视频 ID');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const albumData = await apiRequest<{ name: string; parentId?: string | null }>(
        'GET',
        `/albums/${albumId}`,
      ).catch(() => ({ name: '相册', parentId: null }));

      const parentId = albumData.parentId ?? null;
      let resolvedParentName: string | null = null;
      if (parentId) {
        const parentData = await apiRequest<{ name: string }>('GET', `/albums/${parentId}`).catch(
          () => ({ name: '相册' }),
        );
        resolvedParentName = parentData.name;
      }

      const [assetData, keyframeData] = await Promise.all([
        getAsset(assetId),
        getKeyframes(assetId).catch(() => ({ keyframes: [], duration: 0 })),
      ]);

      setAlbumName(albumData.name);
      setParentAlbumId(parentId);
      setParentAlbumName(resolvedParentName);
      setAsset(assetData);
      setDuration(keyframeData.duration);
      setKeyframes(
        keyframeData.keyframes.map((kf) => ({
          timestamp: kf.selectedFrameTime,
          thumbnailUrl: getKeyframeImageUrl(assetId, kf.intervalIndex),
        })),
      );
      if (keyframeData.keyframes.length > 0) {
        setAwaitingKeyframes(false);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('加载视频详情失败，请稍后重试。');
      }
    } finally {
      setIsLoading(false);
    }
  }, [albumId, assetId]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (!awaitingKeyframes || keyframes.length > 0) return;
    const timer = window.setInterval(() => {
      void refreshKeyframes();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [awaitingKeyframes, keyframes.length, refreshKeyframes]);

  const handleSeek = useCallback((time: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = Math.max(0, Math.min(video.duration || time, time));
    setCurrentTime(video.currentTime);
  }, []);

  const handleDownload = useCallback(() => {
    if (!asset) return;
    void triggerDownload(asset.id, asset.filename);
  }, [asset]);

  const albumTarget = useMemo(
    () =>
      parentAlbumId
        ? `/albums/${parentAlbumId}/series/${albumId}`
        : `/albums/${albumId}`,
    [albumId, parentAlbumId],
  );

  const handleDelete = useCallback(async () => {
    if (!asset) return;
    if (!window.confirm(`确定要删除视频 "${asset.filename}" 吗？此操作不可撤销。`)) {
      return;
    }
    try {
      await deleteAsset(asset.id);
      navigate(albumTarget);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('删除失败，请稍后重试。');
      }
    }
  }, [asset, albumTarget, navigate]);

  const dimensions = useMemo(() => {
    const width = asset?.metadata?.width;
    const height = asset?.metadata?.height;
    return width && height ? `${width} × ${height}` : undefined;
  }, [asset]);

  if (isLoading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh' }}>
        <CircularProgress aria-label="loading video" />
      </Box>
    );
  }

  if (error || !asset) {
    return (
      <Alert severity="error" sx={{ mt: 2 }}>
        {error ?? '视频不存在'}
        <Button component={RouterLink} to={albumTarget} startIcon={<ArrowBackIcon />} sx={{ ml: 2 }}>
          返回相册
        </Button>
      </Alert>
    );
  }

  const isVideo = asset.mimeType.startsWith('video/');
  const effectiveDuration = duration > 0 ? duration : asset.metadata?.duration ?? 0;

  return (
    <Box>
      <Breadcrumbs aria-label="breadcrumb" sx={{ mb: 1, ...breadcrumbNavSx }}>
        <Link component={RouterLink} to="/albums" underline="hover" color="inherit" sx={breadcrumbLinkSx}>
          相册
        </Link>
        {parentAlbumId ? (
          <>
            <Link
              component={RouterLink}
              to={`/albums/${parentAlbumId}`}
              underline="hover"
              color="inherit"
              sx={breadcrumbLinkSx}
            >
              {parentAlbumName ?? '相册'}
            </Link>
            <Link
              component={RouterLink}
              to={albumTarget}
              underline="hover"
              color="inherit"
              sx={breadcrumbLinkSx}
            >
              {albumName}
            </Link>
          </>
        ) : (
          <Link
            component={RouterLink}
            to={`/albums/${albumId}`}
            underline="hover"
            color="inherit"
            sx={breadcrumbLinkSx}
          >
            {albumName}
          </Link>
        )}
        <Typography color="text.primary" noWrap sx={breadcrumbCurrentSx}>
          {asset.filename}
        </Typography>
      </Breadcrumbs>

      {!isVideo && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          该资源不是视频。
        </Alert>
      )}

      <Grid container spacing={3}>
        <Grid item xs={12} md={8}>
          <Paper
            sx={{
              position: 'relative',
              bgcolor: 'common.black',
              borderRadius: 1,
              overflow: 'hidden',
              aspectRatio: '16 / 9',
            }}
          >
            <Box
              ref={videoRef}
              component="video"
              src={getDownloadUrl(asset.id)}
              controls
              preload="metadata"
              onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
              onSeeked={(event) => setCurrentTime(event.currentTarget.currentTime)}
              sx={{
                width: '100%',
                height: '100%',
                objectFit: 'contain',
              }}
            />
          </Paper>

          <Box sx={{ mt: 2 }}>
            <KeyframeTimeline
              keyframes={keyframes}
              duration={effectiveDuration}
              currentTime={currentTime}
              onSeek={handleSeek}
            />
            {isVideo && keyframes.length === 0 && (
              <Box sx={{ mt: 1.5, display: 'flex', justifyContent: 'center' }}>
                <Button
                  variant="outlined"
                  startIcon={<MovieFilterIcon />}
                  onClick={() => setGenerateOpen(true)}
                  disabled={awaitingKeyframes}
                >
                  {awaitingKeyframes ? '关键帧生成中…' : '生成关键帧'}
                </Button>
              </Box>
            )}
          </Box>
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
              {effectiveDuration > 0 && (
                <Typography variant="body2" color="text.secondary">
                  时长：{formatTime(effectiveDuration)}
                </Typography>
              )}
            </Box>

            <Divider sx={{ my: 2 }} />

            <Typography variant="subtitle2" gutterBottom>
              标签
            </Typography>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mb: 2 }}>
              {asset.tags && asset.tags.length > 0 ? (
                asset.tags.map((tag) => <TagChip key={tag.id} tag={tag} />)
              ) : (
                <Typography variant="body2" color="text.secondary">
                  暂无标签
                </Typography>
              )}
            </Box>

            <Divider sx={{ my: 2 }} />

            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              <Button
                variant="contained"
                startIcon={<DownloadIcon />}
                onClick={() => void handleDownload()}
              >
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

      {assetId && (
        <KeyframeGenerateDialog
          open={generateOpen}
          assetId={assetId}
          duration={effectiveDuration}
          onClose={() => setGenerateOpen(false)}
          onQueued={() => setAwaitingKeyframes(true)}
          onCompleted={() => {
            setAwaitingKeyframes(false);
            void refreshKeyframes();
          }}
        />
      )}
    </Box>
  );
}
