import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  CircularProgress,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Pagination,
  Select,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import {
  Image as ImageIcon,
  Movie as MovieIcon,
  Photo as PhotoIcon,
  Search as SearchIcon,
} from '@mui/icons-material';
import { apiRequest, ApiError, searchAssets, type Asset, type Tag } from '@/services/api';
import { MediaCard } from '@/components/MediaCard';
import { MediaLightbox } from '@/components/MediaLightbox';

type FilterType = 'all' | 'image' | 'video';
type SortOption = 'newest' | 'oldest' | 'name' | 'size';

const DEFAULT_LIMIT = 20;

export function Search(): React.JSX.Element {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [query, setQuery] = useState(searchParams.get('q') ?? '');
  const [type, setType] = useState<FilterType>((searchParams.get('type') as FilterType) ?? 'all');
  const [sort, setSort] = useState<SortOption>((searchParams.get('sort') as SortOption) ?? 'newest');
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(
    searchParams.get('tagIds')?.split(',').filter(Boolean) ?? []
  );
  const [dateFrom, setDateFrom] = useState(searchParams.get('dateFrom') ?? '');
  const [dateTo, setDateTo] = useState(searchParams.get('dateTo') ?? '');
  const [page, setPage] = useState(Math.max(1, Number(searchParams.get('page') ?? 1)));

  const [results, setResults] = useState<Asset[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [allTags, setAllTags] = useState<Tag[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const pageCount = useMemo(() => Math.max(1, Math.ceil(total / DEFAULT_LIMIT)), [total]);

  const fetchTags = useCallback(async () => {
    try {
      const tags = await apiRequest<Tag[]>('GET', '/tags');
      setAllTags(tags);
    } catch {
      setAllTags([]);
    }
  }, []);

  useEffect(() => {
    void fetchTags();
  }, [fetchTags]);

  const fetchResults = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const data = await searchAssets({
        q: query.trim() || undefined,
        type: type === 'all' ? undefined : type,
        tagIds: selectedTagIds.length > 0 ? selectedTagIds : undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        sort,
        page,
        limit: DEFAULT_LIMIT,
      });
      setResults(data.items);
      setTotal(data.total);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('搜索失败，请稍后重试。');
      }
    } finally {
      setIsLoading(false);
    }
  }, [query, type, selectedTagIds, dateFrom, dateTo, sort, page]);

  useEffect(() => {
    void fetchResults();
  }, [fetchResults]);

  const updateSearchParams = useCallback(() => {
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (type !== 'all') params.set('type', type);
    if (selectedTagIds.length > 0) params.set('tagIds', selectedTagIds.join(','));
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    if (sort !== 'newest') params.set('sort', sort);
    if (page > 1) params.set('page', String(page));
    setSearchParams(params, { replace: true });
  }, [query, type, selectedTagIds, dateFrom, dateTo, sort, page, setSearchParams]);

  useEffect(() => {
    updateSearchParams();
  }, [updateSearchParams]);

  const imageResults = useMemo(
    () => results.filter((asset) => asset.mimeType.startsWith('image/')),
    [results]
  );

  const handleSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setPage(1);
    void fetchResults();
  };

  const handleTypeChange = (_: React.MouseEvent<HTMLElement>, value: FilterType | null) => {
    if (value) {
      setType(value);
      setPage(1);
    }
  };

  const handleAssetClick = (asset: Asset) => {
    if (asset.mimeType.startsWith('video/')) {
      navigate(`/albums/${asset.albumId}/video/${asset.id}`);
    } else {
      const index = imageResults.findIndex((a) => a.id === asset.id);
      setLightboxIndex(index >= 0 ? index : null);
    }
  };

  const handleTagsChange = (assetId: string, updatedTags: Asset['tags']) => {
    setResults((prev) =>
      prev.map((asset) => (asset.id === assetId ? { ...asset, tags: updatedTags } : asset))
    );
  };

  const activeFilterCount =
    (type !== 'all' ? 1 : 0) +
    (selectedTagIds.length > 0 ? 1 : 0) +
    (dateFrom || dateTo ? 1 : 0);

  return (
    <Box sx={{ position: 'relative', minHeight: '60vh' }}>
      <Typography variant="h4" component="h1" gutterBottom sx={{ fontWeight: 700 }}>
        全局搜索
      </Typography>

      <Box component="form" onSubmit={handleSearchSubmit} sx={{ mb: 3 }}>
        <TextField
          fullWidth
          placeholder="搜索文件名"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          slotProps={{
            input: {
              startAdornment: <SearchIcon sx={{ color: 'action.active', mr: 1 }} />,
            },
          }}
          sx={{ mb: 2 }}
        />

        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 2,
            alignItems: 'center',
          }}
        >
          <ToggleButtonGroup
            value={type}
            exclusive
            onChange={handleTypeChange}
            aria-label="文件类型"
            size="small"
          >
            <ToggleButton value="all" aria-label="全部">
              全部
            </ToggleButton>
            <ToggleButton value="image" aria-label="图片">
              <ImageIcon sx={{ mr: 0.5 }} fontSize="small" />
              图片
            </ToggleButton>
            <ToggleButton value="video" aria-label="视频">
              <MovieIcon sx={{ mr: 0.5 }} fontSize="small" />
              视频
            </ToggleButton>
          </ToggleButtonGroup>

          <Autocomplete<Tag, true, false, false>
            multiple
            size="small"
            options={allTags}
            getOptionLabel={(option) => option.name}
            value={allTags.filter((tag) => selectedTagIds.includes(tag.id))}
            onChange={(_, value) => {
              setSelectedTagIds(value.map((tag) => tag.id));
              setPage(1);
            }}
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
              <TextField {...params} label="标签" placeholder="选择标签" />
            )}
            sx={{ minWidth: 240 }}
          />

          <TextField
            label="开始日期"
            type="date"
            size="small"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            slotProps={{ inputLabel: { shrink: true } }}
          />

          <TextField
            label="结束日期"
            type="date"
            size="small"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            slotProps={{ inputLabel: { shrink: true } }}
          />

          <FormControl size="small" sx={{ minWidth: 140 }}>
            <InputLabel id="search-sort-label">排序</InputLabel>
            <Select
              labelId="search-sort-label"
              value={sort}
              label="排序"
              onChange={(e) => {
                setSort(e.target.value as SortOption);
                setPage(1);
              }}
            >
              <MenuItem value="newest">最新上传</MenuItem>
              <MenuItem value="oldest">最早上传</MenuItem>
              <MenuItem value="name">文件名</MenuItem>
              <MenuItem value="size">文件大小</MenuItem>
            </Select>
          </FormControl>

          <Button type="submit" variant="contained" sx={{ ml: 'auto' }}>
            搜索
          </Button>
        </Box>
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}

      {!isLoading && results.length > 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          共 {total} 条结果
          {activeFilterCount > 0 && ` · 已启用 ${activeFilterCount} 个筛选条件`}
        </Typography>
      )}

      {isLoading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 320 }}>
          <CircularProgress aria-label="searching" />
        </Box>
      ) : results.length === 0 ? (
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 360,
            textAlign: 'center',
          }}
        >
          <PhotoIcon sx={{ fontSize: 64, color: 'action.disabled', mb: 2 }} />
          <Typography variant="h6" color="text.secondary" gutterBottom>
            未找到匹配的资源
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3, maxWidth: 480 }}>
            尝试缩短关键词、切换文件类型，或清除标签与日期筛选。
          </Typography>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', justifyContent: 'center' }}>
            {query.trim() && (
              <Button variant="outlined" size="small" onClick={() => setQuery('')}>
                清除关键词
              </Button>
            )}
            {type !== 'all' && (
              <Button variant="outlined" size="small" onClick={() => setType('all')}>
                重置类型
              </Button>
            )}
            {selectedTagIds.length > 0 && (
              <Button variant="outlined" size="small" onClick={() => setSelectedTagIds([])}>
                清除标签
              </Button>
            )}
            {(dateFrom || dateTo) && (
              <Button
                variant="outlined"
                size="small"
                onClick={() => {
                  setDateFrom('');
                  setDateTo('');
                }}
              >
                清除日期
              </Button>
            )}
            {(query.trim() || type !== 'all' || selectedTagIds.length > 0 || dateFrom || dateTo) && (
              <Button
                variant="contained"
                size="small"
                onClick={() => {
                  setQuery('');
                  setType('all');
                  setSelectedTagIds([]);
                  setDateFrom('');
                  setDateTo('');
                  setSort('newest');
                  setPage(1);
                }}
              >
                重置全部
              </Button>
            )}
          </Box>
        </Box>
      ) : (
        <>
          <Grid container spacing={{ xs: 2, md: 3 }}>
            {results.map((asset) => (
              <Grid key={asset.id} item xs={12} sm={6} md={4} lg={3}>
                <MediaCard asset={asset} onClick={() => handleAssetClick(asset)} />
              </Grid>
            ))}
          </Grid>

          {pageCount > 1 && (
            <Box sx={{ display: 'flex', justifyContent: 'center', mt: 4 }}>
              <Pagination
                count={pageCount}
                page={page}
                onChange={(_, value) => setPage(value)}
                color="primary"
              />
            </Box>
          )}
        </>
      )}

      {lightboxIndex !== null && (
        <MediaLightbox
          assets={imageResults}
          currentIndex={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onChangeIndex={setLightboxIndex}
          onTagsChange={handleTagsChange}
        />
      )}
    </Box>
  );
}
