import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  IconButton,
  Portal,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  Label as LabelIcon,
} from '@mui/icons-material';
import {
  ApiError,
  createTag,
  deleteTag,
  getAssetsByTag,
  getTags,
  updateTag,
  type Tag,
} from '@/services/api';
import { MediaCard } from '@/components/MediaCard';
import { MediaLightbox } from '@/components/MediaLightbox';
import type { Asset } from './AlbumDetail';

const PRESET_COLORS = [
  '#ef4444',
  '#f97316',
  '#f59e0b',
  '#84cc16',
  '#10b981',
  '#06b6d4',
  '#3b82f6',
  '#6366f1',
  '#8b5cf6',
  '#d946ef',
  '#f43f5e',
  '#64748b',
];

export function Tags(): React.JSX.Element {
  const navigate = useNavigate();

  const [tags, setTags] = useState<Tag[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingTag, setEditingTag] = useState<Tag | null>(null);
  const [formName, setFormName] = useState('');
  const [formColor, setFormColor] = useState(PRESET_COLORS[0]);
  const [isSaving, setIsSaving] = useState(false);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [tagToDelete, setTagToDelete] = useState<Tag | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [detailTag, setDetailTag] = useState<Tag | null>(null);
  const [detailAssets, setDetailAssets] = useState<Asset[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailLightboxIndex, setDetailLightboxIndex] = useState<number | null>(null);

  const loadTags = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await getTags(true);
      setTags(data);
    } catch (err) {
      setError('加载标签失败，请稍后重试。');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadTags();
  }, []);

  const openCreateDialog = () => {
    setEditingTag(null);
    setFormName('');
    setFormColor(PRESET_COLORS[0]);
    setDialogOpen(true);
  };

  const openEditDialog = (tag: Tag) => {
    setEditingTag(tag);
    setFormName(tag.name);
    setFormColor(tag.color ?? PRESET_COLORS[0]);
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setEditingTag(null);
  };

  const handleSave = async () => {
    const name = formName.trim();
    if (!name) return;

    setIsSaving(true);
    try {
      if (editingTag) {
        await updateTag(editingTag.id, { name, color: formColor });
      } else {
        await createTag({ name, color: formColor });
      }
      setDialogOpen(false);
      await loadTags();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('保存标签失败，请稍后重试。');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const confirmDelete = (tag: Tag) => {
    setTagToDelete(tag);
    setDeleteDialogOpen(true);
  };

  const handleDelete = async () => {
    if (!tagToDelete) return;
    setIsDeleting(true);
    try {
      await deleteTag(tagToDelete.id);
      setDeleteDialogOpen(false);
      setTagToDelete(null);
      await loadTags();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('删除标签失败，请稍后重试。');
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const openDetail = async (tag: Tag) => {
    setDetailTag(tag);
    setDetailAssets([]);
    setDetailLightboxIndex(null);
    setDetailLoading(true);
    try {
      const result = await getAssetsByTag(tag.id);
      setDetailAssets(result.items as Asset[]);
    } catch (err) {
      setError('加载标签下的资源失败，请稍后重试。');
    } finally {
      setDetailLoading(false);
    }
  };

  const closeDetail = () => {
    setDetailTag(null);
    setDetailAssets([]);
    setDetailLightboxIndex(null);
  };

  const handleAssetClick = (asset: Asset, index: number) => {
    if (asset.mimeType.startsWith('video/')) {
      navigate(`/albums/${asset.albumId}/video/${asset.id}`);
    } else {
      setDetailLightboxIndex(index);
    }
  };

  if (isLoading) {
    return (
      <Grid container spacing={3}>
        {Array.from({ length: 6 }).map((_, i) => (
          <Grid key={i} item xs={12} sm={6} md={4} lg={4}>
            <Card sx={{ borderRadius: 1 }}>
              <CardContent sx={{ p: 2.5 }}>
                <Stack direction="row" spacing={2} alignItems="center">
                  <Skeleton variant="circular" width={40} height={40} />
                  <Box sx={{ flexGrow: 1 }}>
                    <Skeleton variant="text" width="50%" />
                    <Skeleton variant="text" width="30%" />
                  </Box>
                </Stack>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>
    );
  }

  return (
    <Box>
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: { xs: 'flex-start', sm: 'center' },
          mb: 3,
          gap: 2,
          flexDirection: { xs: 'column', sm: 'row' },
        }}
      >
        <Typography variant="h4" component="h1" sx={{ fontWeight: 700 }}>
          标签
        </Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={openCreateDialog}>
          新建标签
        </Button>
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 3 }} action={<Button onClick={loadTags}>重试</Button>}>
          {error}
        </Alert>
      )}

      {tags.length === 0 ? (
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
          <LabelIcon sx={{ fontSize: 64, color: 'action.disabled', mb: 2 }} />
          <Typography variant="h6" color="text.secondary" gutterBottom>
            还没有标签
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            点击右上角按钮创建第一个标签
          </Typography>
          <Button variant="contained" startIcon={<AddIcon />} onClick={openCreateDialog}>
            新建标签
          </Button>
        </Box>
      ) : (
        <Grid container spacing={3}>
          {tags.map((tag) => (
            <Grid key={tag.id} item xs={12} sm={6} md={4} lg={4}>
              <Card
                sx={{
                  position: 'relative',
                  borderRadius: 1,
                  overflow: 'hidden',
                  transition: 'transform 0.2s ease, box-shadow 0.2s ease',
                  '&:hover': {
                    transform: 'translateY(-3px)',
                    boxShadow: '0 10px 24px rgba(0,0,0,0.1)',
                  },
                }}
              >
                <CardActionArea onClick={() => void openDetail(tag)}>
                  <Stack direction="row" alignItems="stretch">
                    <Box sx={{ width: 12, bgcolor: tag.color ?? 'grey.400', flexShrink: 0 }} />
                    <CardContent sx={{ flexGrow: 1, minWidth: 0, py: 2.5, px: 2.5 }}>
                      <Stack direction="row" spacing={2} alignItems="center">
                        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                          <Typography variant="h6" noWrap title={tag.name}>
                            {tag.name}
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            {tag.assetCount ?? 0} 个资源
                          </Typography>
                        </Box>
                      </Stack>
                    </CardContent>
                  </Stack>
                </CardActionArea>
                <Stack
                  direction="row"
                  spacing={0.5}
                  sx={{ position: 'absolute', top: 8, right: 8 }}
                >
                  <IconButton
                    size="small"
                    aria-label={`编辑 ${tag.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      openEditDialog(tag);
                    }}
                    sx={{ '&:hover': { bgcolor: 'action.hover' } }}
                  >
                    <EditIcon fontSize="small" />
                  </IconButton>
                  <IconButton
                    size="small"
                    color="error"
                    aria-label={`删除 ${tag.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      confirmDelete(tag);
                    }}
                    sx={{ '&:hover': { bgcolor: 'error.lighter' } }}
                  >
                    <DeleteIcon fontSize="small" />
                  </IconButton>
                </Stack>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}

      <Dialog open={dialogOpen} onClose={closeDialog} fullWidth maxWidth="sm">
        <DialogTitle>{editingTag ? '编辑标签' : '新建标签'}</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            margin="dense"
            label="标签名称"
            fullWidth
            value={formName}
            onChange={(e) => setFormName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                void handleSave();
              }
            }}
          />
          <Typography variant="subtitle2" sx={{ mt: 2, mb: 1 }}>
            颜色
          </Typography>
          <Stack
            direction="row"
            spacing={1}
            flexWrap="wrap"
            useFlexGap
            role="radiogroup"
            aria-label="标签颜色"
          >
            {PRESET_COLORS.map((color) => {
              const isSelected = formColor === color;
              return (
                <Box
                  key={color}
                  role="radio"
                  aria-checked={isSelected}
                  aria-label={`颜色 ${color}`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => setFormColor(color)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setFormColor(color);
                    }
                  }}
                  sx={{
                    width: 36,
                    height: 36,
                    borderRadius: '50%',
                    bgcolor: color,
                    cursor: 'pointer',
                    outline: isSelected ? '3px solid' : 'none',
                    outlineColor: 'text.primary',
                    outlineOffset: 2,
                    transition: 'transform 0.15s ease',
                    '&:hover': { transform: 'scale(1.1)' },
                  }}
                />
              );
            })}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialog} disabled={isSaving}>
            取消
          </Button>
          <Button onClick={() => void handleSave()} variant="contained" disabled={isSaving || !formName.trim()}>
            保存
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={deleteDialogOpen} onClose={() => setDeleteDialogOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>删除标签？</DialogTitle>
        <DialogContent>
          <Typography>
            确定要删除 “{tagToDelete?.name}” 吗？该标签会从所有资源中移除。
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteDialogOpen(false)} disabled={isDeleting}>
            取消
          </Button>
          <Button color="error" variant="contained" onClick={() => void handleDelete()} disabled={isDeleting}>
            删除
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={detailTag !== null} onClose={closeDetail} fullWidth maxWidth="lg" scroll="paper">
        <DialogTitle>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
            <LabelIcon sx={{ color: detailTag?.color ?? 'grey.400' }} />
            <span>“{detailTag?.name}” 下的资源</span>
            <Chip size="small" label={`${detailAssets.length} 个资源`} sx={{ ml: 1 }} />
          </Stack>
        </DialogTitle>
        <DialogContent dividers>
          {detailLoading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
              <CircularProgress />
            </Box>
          ) : detailAssets.length === 0 ? (
            <Typography color="text.secondary">该标签下没有资源。</Typography>
          ) : (
            <Grid container spacing={2}>
              {detailAssets.map((asset, index) => (
                <Grid key={asset.id} item xs={12} sm={6} md={4} lg={3}>
                  <MediaCard asset={asset} onClick={() => handleAssetClick(asset, index)} />
                </Grid>
              ))}
            </Grid>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDetail}>关闭</Button>
        </DialogActions>
      </Dialog>

      {detailLightboxIndex !== null && (
        <Portal>
          <MediaLightbox
            assets={detailAssets}
            currentIndex={detailLightboxIndex}
            onClose={() => setDetailLightboxIndex(null)}
            onChangeIndex={setDetailLightboxIndex}
          />
        </Portal>
      )}
    </Box>
  );
}
