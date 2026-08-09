import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  Autocomplete,
  Badge,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Fab,
  FormControlLabel,
  Grid,
  IconButton,
  Pagination,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Toolbar,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import {
  Add as AddIcon,
  CloudDownload as DownloadIcon,
  CloudUpload as UploadIcon,
  MovieFilter as MovieFilterIcon,
  Photo as PhotoIcon,
  Share as ShareIcon,
  Collections as CollectionsIcon,
} from '@mui/icons-material';
import {
  apiRequest,
  ApiError,
  createAlbum,
  triggerDownload,
  listAlbumAssets,
  type Asset,
  type AlbumAssetStats,
  type Tag,
} from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';
import { formatBytes } from '@/utils/formatBytes';
import { useUploadQueue } from '@/hooks/useUploadQueue';
import { UploadProgressPanel } from '@/components/UploadProgressPanel';
import { KeyframeQueueDialog } from '@/components/KeyframeQueueDialog';
import { MediaCard } from '@/components/MediaCard';
import { MediaLightbox } from '@/components/MediaLightbox';
import { SeriesCard } from '@/components/SeriesCard';
import { AlbumShareDialog } from '@/components/AlbumShareDialog';
import { VirtualAssetGrid } from '@/components/VirtualAssetGrid';
import type { Album } from './AlbumList';

export type { Asset } from '@/services/api';

type FilterType = 'all' | 'image' | 'video' | 'series';

const PAGE_LIMIT = 48;

function hasFileDrag(dataTransfer: DataTransfer): boolean {
  return Array.from(dataTransfer.types).includes('Files');
}

function matchesSelectedTags(selectedTagIds: string[], assetTagSets: string[][] | undefined): boolean {
  if (selectedTagIds.length === 0) {
    return true;
  }
  if (!assetTagSets || assetTagSets.length === 0) {
    return false;
  }
  return assetTagSets.some((tagIds) => selectedTagIds.every((tagId) => tagIds.includes(tagId)));
}

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

export function AlbumDetail(): React.JSX.Element {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const theme = useTheme();
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragCounterRef = useRef(0);
  const [album, setAlbum] = useState<Album | null>(null);
  const [seriesList, setSeriesList] = useState<Album[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [assetTotal, setAssetTotal] = useState(0);
  const [stats, setStats] = useState<AlbumAssetStats>({ imageCount: 0, videoCount: 0, totalSize: 0 });
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [isAssetsLoading, setIsAssetsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [queueDialogOpen, setQueueDialogOpen] = useState(false);
  const [queueCounts, setQueueCounts] = useState<{ waiting: number; active: number } | null>(null);
  const [filterType, setFilterType] = useState<FilterType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebouncedValue(searchQuery.trim(), 300);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [allTags, setAllTags] = useState<Tag[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [createSeriesOpen, setCreateSeriesOpen] = useState(false);
  const [newSeriesName, setNewSeriesName] = useState('');
  const [isCreatingSeries, setIsCreatingSeries] = useState(false);

  const pageCount = useMemo(
    () => Math.max(1, Math.ceil(assetTotal / PAGE_LIMIT)),
    [assetTotal]
  );

  const handleAssetCreated = useCallback((asset: Asset) => {
    setStats((prev) => ({
      imageCount: prev.imageCount + (asset.mimeType.startsWith('image/') ? 1 : 0),
      videoCount: prev.videoCount + (asset.mimeType.startsWith('video/') ? 1 : 0),
      totalSize: prev.totalSize + asset.fileSize,
    }));
    setAssetTotal((prev) => prev + 1);
    setAssets((prev) => {
      if (prev.some((a) => a.id === asset.id)) {
        return prev;
      }
      return [asset, ...prev].slice(0, PAGE_LIMIT);
    });
  }, []);

  const uploadQueue = useUploadQueue({
    targetAlbumPath: album?.relativePath ?? '',
    onAssetCreated: handleAssetCreated,
  });

  const fetchAlbumMeta = useCallback(async () => {
    if (!id) {
      setError('相册 ID 缺失');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const [albumData, tagsData] = await Promise.all([
        apiRequest<Album>('GET', `/albums/${id}`),
        apiRequest<Tag[]>('GET', '/tags'),
      ]);
      setAlbum(albumData);
      setSeriesList(albumData.children ?? []);
      setAllTags(tagsData);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('加载相册详情失败，请稍后重试。');
      }
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  const fetchAssets = useCallback(async () => {
    if (!id || filterType === 'series') {
      setAssets([]);
      setAssetTotal(0);
      return;
    }

    setIsAssetsLoading(true);
    try {
      const result = await listAlbumAssets(id, {
        tags: true,
        stats: true,
        type: filterType === 'image' || filterType === 'video' ? filterType : undefined,
        q: debouncedSearch || undefined,
        tagIds: selectedTagIds.length > 0 ? selectedTagIds : undefined,
        sort: 'newest',
        page,
        limit: PAGE_LIMIT,
      });
      setAssets(result.items);
      setAssetTotal(result.total);
      if (result.stats) {
        setStats(result.stats);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('加载相册资源失败，请稍后重试。');
      }
    } finally {
      setIsAssetsLoading(false);
    }
  }, [id, filterType, debouncedSearch, selectedTagIds, page]);

  useEffect(() => {
    void fetchAlbumMeta();
  }, [fetchAlbumMeta]);

  useEffect(() => {
    void fetchAssets();
  }, [fetchAssets]);

  useEffect(() => {
    setPage(1);
    setLightboxIndex(null);
  }, [filterType, debouncedSearch, selectedTagIds]);

  useEffect(() => {
    if (user?.role !== 'admin') return;

    const fetchQueueCounts = async () => {
      try {
        const data = await apiRequest<{ counts: { waiting: number; active: number } }>(
          'GET',
          '/admin/queue/keyframes'
        );
        setQueueCounts(data.counts);
      } catch {
        setQueueCounts(null);
      }
    };

    void fetchQueueCounts();
    const interval = setInterval(() => void fetchQueueCounts(), 10000);
    return () => clearInterval(interval);
  }, [user?.role]);

  useEffect(() => {
    if (!selectionMode) {
      setSelectedIds(new Set());
    }
  }, [selectionMode]);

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
    [uploadQueue],
  );

  const handleFileInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      uploadQueue.addFiles(e.target.files);
      e.target.value = '';
    },
    [uploadQueue],
  );

  const handleCloseUploadPanel = useCallback(() => {
    uploadQueue.clearFinished();
  }, [uploadQueue.clearFinished]);

  const handleCreateSeries = async () => {
    const name = newSeriesName.trim();
    if (!name || !id) return;
    setIsCreatingSeries(true);
    try {
      await createAlbum({ name, parentId: id });
      setCreateSeriesOpen(false);
      setNewSeriesName('');
      await fetchAlbumMeta();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('创建作品集失败，请稍后重试。');
      }
    } finally {
      setIsCreatingSeries(false);
    }
  };

  const filteredSeries = useMemo(() => {
    if (filterType !== 'all' && filterType !== 'series') {
      return [];
    }
    const query = searchQuery.trim().toLowerCase();
    return seriesList.filter((series) => {
      const matchesSearch = !query || series.name.toLowerCase().includes(query);
      const matchesTags = matchesSelectedTags(selectedTagIds, series.assetTagSets);
      return matchesSearch && matchesTags;
    });
  }, [seriesList, searchQuery, filterType, selectedTagIds]);

  const toggleSelection = (assetId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(assetId)) {
        next.delete(assetId);
      } else {
        next.add(assetId);
      }
      return next;
    });
  };

  const allFilteredSelected =
    assets.length > 0 && assets.every((asset) => selectedIds.has(asset.id));

  const handleSelectAll = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        for (const asset of assets) {
          next.delete(asset.id);
        }
      } else {
        for (const asset of assets) {
          next.add(asset.id);
        }
      }
      return next;
    });
  };

  const handleBatchDownload = () => {
    const selectedAssets = assets.filter((asset) => selectedIds.has(asset.id));
    for (const asset of selectedAssets) {
      void triggerDownload(asset.id, asset.filename);
    }
  };

  const retryLoad = () => {
    void fetchAlbumMeta();
    void fetchAssets();
  };

  if (isLoading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh' }}>
        <CircularProgress aria-label="loading album" />
      </Box>
    );
  }

  if (error && !album) {
    return (
      <Alert severity="error" sx={{ mt: 2 }} action={<Button onClick={retryLoad}>重试</Button>}>
        {error}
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
              释放以上传文件
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              支持图片和视频
            </Typography>
          </Box>
        </Box>
      )}

      <Typography variant="h4" component="h1" gutterBottom sx={{ fontWeight: 700 }}>
        {album?.name ?? '相册'}
      </Typography>

      <Toolbar
        variant="dense"
        sx={{
          mb: 3,
          px: { xs: 1.5, sm: 2 },
          py: 1.5,
          bgcolor: 'background.paper',
          borderRadius: 1,
          gap: 2,
          flexWrap: 'wrap',
          alignItems: 'center',
          minHeight: 'auto',
        }}
      >
        <TextField
          label="搜索"
          placeholder="按文件名筛选"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          size="small"
          sx={{ minWidth: { md: 240 } }}
        />
        <ToggleButtonGroup
          value={filterType}
          exclusive
          onChange={(_, value) => {
            if (value) {
              setFilterType(value as FilterType);
            }
          }}
          aria-label="文件类型筛选"
          size="small"
        >
          <ToggleButton value="all" aria-label="全部">
            全部
          </ToggleButton>
          <ToggleButton value="image" aria-label="图片">
            图片
          </ToggleButton>
          <ToggleButton value="video" aria-label="视频">
            视频
          </ToggleButton>
          <ToggleButton value="series" aria-label="作品集">
            作品集
          </ToggleButton>
        </ToggleButtonGroup>
        <Autocomplete<Tag, true, false, false>
          multiple
          size="small"
          options={allTags}
          getOptionLabel={(option) => option.name}
          value={allTags.filter((tag) => selectedTagIds.includes(tag.id))}
          onChange={(_, value) => setSelectedTagIds(value.map((tag) => tag.id))}
          renderTags={(value, getTagProps) =>
            value.map((option, index) => (
              <Chip variant="outlined" label={option.name} size="small" {...getTagProps({ index })} key={option.id} />
            ))
          }
          renderInput={(params) => (
            <TextField {...params} label="按标签筛选" placeholder="选择标签" sx={{ minWidth: { md: 240 } }} />
          )}
          sx={{ minWidth: { md: 280 } }}
        />
        <Button
          variant={selectionMode ? 'contained' : 'outlined'}
          size="small"
          onClick={() => setSelectionMode((prev) => !prev)}
        >
          {selectionMode ? '取消选择' : '选择'}
        </Button>
        {album?.ownerId === user?.id && (
          <Button
            variant="outlined"
            size="small"
            startIcon={<ShareIcon />}
            onClick={() => setShareDialogOpen(true)}
          >
            共享
          </Button>
        )}
        {album?.ownerId === user?.id && (
          <Button
            variant="outlined"
            size="small"
            startIcon={<CollectionsIcon />}
            onClick={() => setCreateSeriesOpen(true)}
          >
            创建作品集
          </Button>
        )}
        {selectionMode && (
          <>
            <FormControlLabel
              control={
                <Checkbox
                  checked={allFilteredSelected}
                  indeterminate={
                    assets.some((asset) => selectedIds.has(asset.id)) && !allFilteredSelected
                  }
                  onChange={handleSelectAll}
                  size="small"
                />
              }
              label="全选本页"
            />
            <Button
              variant="contained"
              size="small"
              startIcon={<DownloadIcon />}
              disabled={selectedIds.size === 0}
              onClick={() => void handleBatchDownload()}
            >
              批量下载 ({selectedIds.size})
            </Button>
          </>
        )}
        {user?.role === 'admin' && (
          <Tooltip title="关键帧处理队列">
            <IconButton
              size="small"
              onClick={() => setQueueDialogOpen(true)}
              sx={{ ml: 'auto' }}
            >
              <Badge
                badgeContent={(queueCounts?.waiting ?? 0) + (queueCounts?.active ?? 0)}
                color="primary"
                overlap="circular"
              >
                <MovieFilterIcon />
              </Badge>
            </IconButton>
          </Tooltip>
        )}
      </Toolbar>

      {error && (
        <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {filteredSeries.length === 0 && assets.length === 0 && !isAssetsLoading ? (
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
            {filterType === 'series' ? '还没有作品集' : '还没有内容'}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {filterType === 'series'
              ? '使用工具栏「创建作品集」收纳一组图片'
              : '使用工具栏创建作品集，或点击右下角按钮上传媒体文件'}
          </Typography>
        </Box>
      ) : (
        <Box sx={{ position: 'relative', minHeight: isAssetsLoading ? 200 : undefined }}>
          {isAssetsLoading && (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
              <CircularProgress size={28} aria-label="loading assets" />
            </Box>
          )}
          {!isAssetsLoading && filteredSeries.length > 0 && (
            <Grid container spacing={{ xs: 2, md: 3 }} sx={{ mb: assets.length > 0 ? 3 : 0 }}>
              {filteredSeries.map((series) => (
                <Grid key={series.id} item xs={12} sm={6} md={4} lg={3} xl={2}>
                  <SeriesCard
                    series={series}
                    onClick={() => navigate(`/albums/${id}/series/${series.id}`)}
                  />
                </Grid>
              ))}
            </Grid>
          )}
          {!isAssetsLoading && assets.length > 0 && (
            <VirtualAssetGrid
              items={assets}
              getKey={(asset) => asset.id}
              renderItem={(asset, index) => (
                <MediaCard
                  asset={asset}
                  selectionMode={selectionMode}
                  selected={selectedIds.has(asset.id)}
                  onToggleSelection={() => toggleSelection(asset.id)}
                  onClick={() => {
                    if (selectionMode) {
                      toggleSelection(asset.id);
                    } else {
                      setLightboxIndex(index);
                    }
                  }}
                />
              )}
            />
          )}
          {pageCount > 1 && filterType !== 'series' && (
            <Box sx={{ display: 'flex', justifyContent: 'center', mt: 3 }}>
              <Pagination
                count={pageCount}
                page={page}
                onChange={(_, value) => {
                  setPage(value);
                  setLightboxIndex(null);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                color="primary"
              />
            </Box>
          )}
        </Box>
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
          {seriesList.length} 个作品集 · {stats.imageCount} 张图片 · {stats.videoCount} 个视频 ·{' '}
          {formatBytes(stats.totalSize)}
          {filterType !== 'series' && assetTotal > 0
            ? ` · 当前筛选 ${assetTotal} 项`
            : ''}
        </Typography>
      </Box>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        style={{ display: 'none' }}
        onChange={handleFileInputChange}
      />

      <Fab
        color="primary"
        aria-label="upload files"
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

      {id && (
        <AlbumShareDialog albumId={id} open={shareDialogOpen} onClose={() => setShareDialogOpen(false)} />
      )}

      <KeyframeQueueDialog open={queueDialogOpen} onClose={() => setQueueDialogOpen(false)} />

      <Dialog open={createSeriesOpen} onClose={() => !isCreatingSeries && setCreateSeriesOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>创建作品集</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            将在磁盘创建子文件夹，用于收纳一组图片（漫画、套图等）。
          </Typography>
          <TextField
            autoFocus
            fullWidth
            label="作品集名称"
            value={newSeriesName}
            onChange={(e) => setNewSeriesName(e.target.value)}
            disabled={isCreatingSeries}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleCreateSeries();
            }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateSeriesOpen(false)} disabled={isCreatingSeries}>
            取消
          </Button>
          <Button
            variant="contained"
            onClick={() => void handleCreateSeries()}
            disabled={isCreatingSeries || !newSeriesName.trim()}
          >
            {isCreatingSeries ? '创建中…' : '创建'}
          </Button>
        </DialogActions>
      </Dialog>

      {lightboxIndex !== null && (
        <MediaLightbox
          assets={assets}
          currentIndex={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onChangeIndex={setLightboxIndex}
          onOpenInfo={(asset) => {
            if (asset.mimeType.startsWith('video/')) {
              navigate(`/albums/${id}/video/${asset.id}`);
            } else {
              navigate(`/albums/${id}/photo/${asset.id}`);
            }
          }}
        />
      )}
    </Box>
  );
}
