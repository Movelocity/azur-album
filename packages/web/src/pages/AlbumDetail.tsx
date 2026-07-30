import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Fab,
  FormControlLabel,
  Grid,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { apiRequest, ApiError, triggerDownload, type Tag } from '@/services/api';
import { UploadDialog } from '@/components/UploadDialog';
import { MediaCard } from '@/components/MediaCard';
import { MediaLightbox } from '@/components/MediaLightbox';
import type { Album } from './AlbumList';

export interface AssetTag {
  id: string;
  name: string;
  color: string | null;
}

export interface Asset {
  id: string;
  filename: string;
  mimeType: string;
  relativePath: string;
  fileSize: number;
  albumId: string;
  createdAt: string;
  metadata?: {
    width?: number;
    height?: number;
    duration?: number;
  };
  tags?: AssetTag[];
}

type FilterType = 'all' | 'image' | 'video';

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / k ** i).toFixed(1))} ${sizes[i]}`;
}

export function AlbumDetail(): React.JSX.Element {
  const { id } = useParams<{ id: string }>();
  const [album, setAlbum] = useState<Album | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [filterType, setFilterType] = useState<FilterType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [allTags, setAllTags] = useState<Tag[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const fetchData = useCallback(async () => {
    if (!id) {
      setError('Album ID is missing');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const [albumData, assetsData, tagsData] = await Promise.all([
        apiRequest<Album>('GET', `/albums/${id}`),
        apiRequest<Asset[]>('GET', `/albums/${id}/assets?tags=true`),
        apiRequest<Tag[]>('GET', '/tags'),
      ]);
      setAlbum(albumData);
      setAssets(assetsData);
      setAllTags(tagsData);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Failed to load album details');
      }
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  useEffect(() => {
    setLightboxIndex(null);
  }, [filterType, searchQuery, selectedTagIds]);

  useEffect(() => {
    if (!selectionMode) {
      setSelectedIds(new Set());
    }
  }, [selectionMode]);

  const filteredAssets = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return assets.filter((asset) => {
      const matchesType =
        filterType === 'all' || asset.mimeType.startsWith(`${filterType}/`);
      const matchesSearch =
        !query || asset.filename.toLowerCase().includes(query);
      const matchesTags =
        selectedTagIds.length === 0 ||
        selectedTagIds.every((tagId) =>
          asset.tags?.some((tag) => tag.id === tagId)
        );
      return matchesType && matchesSearch && matchesTags;
    });
  }, [assets, filterType, searchQuery, selectedTagIds]);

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
    filteredAssets.length > 0 &&
    filteredAssets.every((asset) => selectedIds.has(asset.id));

  const handleSelectAll = () => {
    if (allFilteredSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const asset of filteredAssets) {
          next.delete(asset.id);
        }
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const asset of filteredAssets) {
          next.add(asset.id);
        }
        return next;
      });
    }
  };

  const handleBatchDownload = () => {
    const selectedAssets = assets.filter((asset) => selectedIds.has(asset.id));
    for (const asset of selectedAssets) {
      void triggerDownload(asset.id, asset.filename);
    }
  };

  const handleTagsChange = (assetId: string, updatedTags: Asset['tags']) => {
    setAssets((prev) =>
      prev.map((asset) =>
        asset.id === assetId ? { ...asset, tags: updatedTags } : asset
      )
    );
  };

  const stats = useMemo(() => {
    const totalCount = assets.length;
    const totalSize = assets.reduce((sum, asset) => sum + asset.fileSize, 0);
    const imageCount = assets.filter((asset) =>
      asset.mimeType.startsWith('image/')
    ).length;
    const videoCount = assets.filter((asset) =>
      asset.mimeType.startsWith('video/')
    ).length;
    return { totalCount, totalSize, imageCount, videoCount };
  }, [assets]);

  if (isLoading) {
    return (
      <Grid container justifyContent="center" sx={{ mt: 4 }}>
        <CircularProgress />
      </Grid>
    );
  }

  if (error) {
    return (
      <Typography color="error" sx={{ mt: 4 }}>
        {error}
      </Typography>
    );
  }

  return (
    <Box sx={{ position: 'relative' }}>
      <Typography variant="h4" component="h1" gutterBottom>
        {album?.name ?? 'Album'}
      </Typography>
      <Typography variant="body1" color="text.secondary" gutterBottom>
        {album?.relativePath}
      </Typography>

      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={2}
        alignItems={{ xs: 'stretch', md: 'center' }}
        sx={{ mt: 3, mb: 2 }}
        flexWrap="wrap"
        useFlexGap
      >
        <TextField
          label="Search"
          placeholder="Filter by filename"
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
          aria-label="asset type filter"
          size="small"
        >
          <ToggleButton value="all" aria-label="all assets">
            All
          </ToggleButton>
          <ToggleButton value="image" aria-label="images only">
            Images
          </ToggleButton>
          <ToggleButton value="video" aria-label="videos only">
            Videos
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
              <Chip
                variant="outlined"
                label={option.name}
                size="small"
                {...getTagProps({ index })}
                key={option.id}
              />
            ))
          }
          renderInput={(params) => (
            <TextField
              {...params}
              label="Filter by tags"
              placeholder="Select tags"
              sx={{ minWidth: { md: 240 } }}
            />
          )}
          sx={{ minWidth: { md: 280 } }}
        />
        <Button
          variant={selectionMode ? 'contained' : 'outlined'}
          size="small"
          onClick={() => setSelectionMode((prev) => !prev)}
        >
          {selectionMode ? 'Cancel selection' : 'Select'}
        </Button>
        {selectionMode && (
          <>
            <FormControlLabel
              control={
                <Checkbox
                  checked={allFilteredSelected}
                  indeterminate={
                    filteredAssets.some((asset) => selectedIds.has(asset.id)) &&
                    !allFilteredSelected
                  }
                  onChange={handleSelectAll}
                  size="small"
                />
              }
              label="Select all"
            />
            <Button
              variant="contained"
              size="small"
              disabled={selectedIds.size === 0}
              onClick={() => void handleBatchDownload()}
            >
              批量下载 ({selectedIds.size})
            </Button>
          </>
        )}
      </Stack>

      <Stack direction="row" spacing={1} sx={{ mb: 3 }} flexWrap="wrap" useFlexGap>
        <Chip
          label={`${stats.totalCount} total`}
          color="primary"
          variant="outlined"
        />
        <Chip label={`${formatBytes(stats.totalSize)} used`} variant="outlined" />
        <Chip label={`${stats.imageCount} images`} variant="outlined" />
        <Chip label={`${stats.videoCount} videos`} variant="outlined" />
      </Stack>

      {filteredAssets.length === 0 ? (
        <Typography color="text.secondary">
          No assets match the current filter.
        </Typography>
      ) : (
        <Grid container spacing={3}>
          {filteredAssets.map((asset) => (
            <Grid key={asset.id} xs={12} sm={6} md={4} lg={3}>
              <MediaCard
                asset={asset}
                selectionMode={selectionMode}
                selected={selectedIds.has(asset.id)}
                onClick={() => {
                  if (selectionMode) {
                    toggleSelection(asset.id);
                  } else {
                    setLightboxIndex(filteredAssets.indexOf(asset));
                  }
                }}
              />
            </Grid>
          ))}
        </Grid>
      )}

      <Fab
        color="primary"
        aria-label="upload files"
        onClick={() => setDialogOpen(true)}
        sx={{ position: 'fixed', bottom: 24, right: 24 }}
      >
        +
      </Fab>

      {id && (
        <UploadDialog
          open={dialogOpen}
          onClose={() => setDialogOpen(false)}
          albumId={id}
          onComplete={fetchData}
        />
      )}

      {lightboxIndex !== null && (
        <MediaLightbox
          assets={filteredAssets}
          currentIndex={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onChangeIndex={setLightboxIndex}
          onTagsChange={handleTagsChange}
        />
      )}
    </Box>
  );
}
