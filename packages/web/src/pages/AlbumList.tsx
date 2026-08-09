import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  CardMedia,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Fab,
  Grid,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Skeleton,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import {
  Add as AddIcon,
  PhotoLibrary as AlbumIcon,
  MoreVert as MoreVertIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  Image as ImageIcon,
} from '@mui/icons-material';
import { CoverLayoutPreview } from '@/components/CoverLayoutPreview';
import {
  apiRequest,
  ApiError,
  updateAlbum,
  deleteAlbum,
  getThumbnailUrl,
  listCoverTemplates,
  listAlbumAssets,
  type Album,
  type Asset,
  type CoverTemplate,
} from '@/services/api';

export type { Album } from '@/services/api';

const GRADIENTS = [
  'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
  'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
  'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
  'linear-gradient(135deg, #43e97b 0%, #38f9d7 100%)',
  'linear-gradient(135deg, #fa709a 0%, #fee140 100%)',
  'linear-gradient(135deg, #30cfd0 0%, #330867 100%)',
  'linear-gradient(135deg, #ff9a9e 0%, #fecfef 100%)',
  'linear-gradient(135deg, #a18cd1 0%, #fbc2eb 100%)',
];

// function formatDate(iso: string): string {
//   return new Date(iso).toLocaleDateString('zh-CN', {
//     year: 'numeric',
//     month: 'long',
//     day: 'numeric',
//   });
// }

export function AlbumList(): React.JSX.Element {
  const navigate = useNavigate();
  const theme = useTheme();
  const isXs = useMediaQuery(theme.breakpoints.down('sm'));

  const [albums, setAlbums] = useState<Album[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [newAlbumName, setNewAlbumName] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [menuAlbum, setMenuAlbum] = useState<Album | null>(null);

  const [renameDialogOpen, setRenameDialogOpen] = useState(false);
  const [renameAlbum, setRenameAlbum] = useState<Album | null>(null);
  const [renameName, setRenameName] = useState('');
  const [isRenaming, setIsRenaming] = useState(false);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [albumToDelete, setAlbumToDelete] = useState<Album | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [coverDialogOpen, setCoverDialogOpen] = useState(false);
  const [coverAlbum, setCoverAlbum] = useState<Album | null>(null);
  const [coverAssets, setCoverAssets] = useState<Asset[]>([]);
  const [selectedCoverAssetId, setSelectedCoverAssetId] = useState<string | null>(null);
  const [coverLoading, setCoverLoading] = useState(false);
  const [isSettingCover, setIsSettingCover] = useState(false);
  const [coverMode, setCoverMode] = useState<'single' | 'template'>('single');
  const [coverTemplates, setCoverTemplates] = useState<CoverTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [selectedTemplateAssetIds, setSelectedTemplateAssetIds] = useState<string[]>([]);

  const [failedCovers, setFailedCovers] = useState<Set<string>>(new Set());

  const fetchAlbums = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await apiRequest<Album[]>('GET', '/albums');
      setAlbums(data);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('加载相册失败，请稍后重试。');
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchAlbums();
  }, []);

  const handleCreate = async () => {
    const name = newAlbumName.trim();
    if (!name) return;
    setIsCreating(true);
    try {
      await apiRequest<Album>('POST', '/albums', { name });
      setCreateDialogOpen(false);
      setNewAlbumName('');
      await fetchAlbums();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('创建相册失败，请稍后重试。');
      }
    } finally {
      setIsCreating(false);
    }
  };

  const handleCloseCreate = () => {
    setCreateDialogOpen(false);
    setNewAlbumName('');
  };

  const openMenu = (event: React.MouseEvent<HTMLButtonElement>, album: Album) => {
    event.stopPropagation();
    setMenuAnchor(event.currentTarget);
    setMenuAlbum(album);
  };

  const closeMenu = () => {
    setMenuAnchor(null);
    setMenuAlbum(null);
  };

  const startRename = (album: Album) => {
    setRenameAlbum(album);
    setRenameName(album.name);
    setRenameDialogOpen(true);
    closeMenu();
  };

  const handleRename = async () => {
    if (!renameAlbum) return;
    const name = renameName.trim();
    if (!name || name === renameAlbum.name) {
      setRenameDialogOpen(false);
      return;
    }
    setIsRenaming(true);
    try {
      await updateAlbum(renameAlbum.id, { name });
      setRenameDialogOpen(false);
      await fetchAlbums();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('重命名相册失败，请稍后重试。');
      }
    } finally {
      setIsRenaming(false);
    }
  };

  const startDelete = (album: Album) => {
    setAlbumToDelete(album);
    setDeleteDialogOpen(true);
    closeMenu();
  };

  const handleDelete = async () => {
    if (!albumToDelete) return;
    setIsDeleting(true);
    try {
      await deleteAlbum(albumToDelete.id);
      setDeleteDialogOpen(false);
      await fetchAlbums();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('删除相册失败，请稍后重试。');
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const startSetCover = async (album: Album) => {
    setCoverAlbum(album);
    setSelectedCoverAssetId(album.coverAssetId);
    setCoverAssets([]);
    setCoverMode(album.coverTemplateId ? 'template' : 'single');
    setSelectedTemplateId(album.coverTemplateId ?? null);
    setSelectedTemplateAssetIds(album.coverAssetIds ?? []);
    setCoverTemplates([]);
    setCoverDialogOpen(true);
    setCoverLoading(true);
    closeMenu();
    try {
      const [rows, templates] = await Promise.all([
        listAlbumAssets(album.id, { limit: 100, page: 1, sort: 'newest' }),
        listCoverTemplates(),
      ]);
      setCoverAssets(rows.items);
      setCoverTemplates(templates);
      if (!album.coverTemplateId && templates.length > 0) {
        // keep single mode default; templates ready for switch
      }
      if (album.coverTemplateId && !templates.some((t) => t.id === album.coverTemplateId)) {
        setSelectedTemplateId(templates[0]?.id ?? null);
        setSelectedTemplateAssetIds([]);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('加载相册资源失败，请稍后重试。');
      }
    } finally {
      setCoverLoading(false);
    }
  };

  const selectedTemplate = coverTemplates.find((t) => t.id === selectedTemplateId) ?? null;
  const templateSlotCount = selectedTemplate?.slots.length ?? 0;

  const toggleTemplateAsset = (assetId: string) => {
    setSelectedTemplateAssetIds((prev) => {
      const idx = prev.indexOf(assetId);
      if (idx >= 0) {
        return prev.filter((id) => id !== assetId);
      }
      if (templateSlotCount > 0 && prev.length >= templateSlotCount) {
        return [...prev.slice(0, -1), assetId];
      }
      return [...prev, assetId];
    });
  };

  const handleSetCover = async () => {
    if (!coverAlbum) return;
    setIsSettingCover(true);
    try {
      if (coverMode === 'template') {
        if (!selectedTemplateId || selectedTemplateAssetIds.length !== templateSlotCount) {
          setError(`请选择模版并选满 ${templateSlotCount} 张图片`);
          return;
        }
        await updateAlbum(coverAlbum.id, {
          coverTemplateId: selectedTemplateId,
          coverAssetIds: selectedTemplateAssetIds,
        });
      } else {
        await updateAlbum(coverAlbum.id, { coverAssetId: selectedCoverAssetId });
      }
      setCoverDialogOpen(false);
      await fetchAlbums();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('设置封面失败，请稍后重试。');
      }
    } finally {
      setIsSettingCover(false);
    }
  };

  const skeletonCards = Array.from({ length: 6 }).map((_, index) => (
    <Grid key={index} item xs={12} sm={6} md={4} lg={3} xl={2}>
      <Card sx={{ borderRadius: 1, overflow: 'hidden' }}>
        <Box sx={{ position: 'relative', height: 200 }}>
          <Skeleton variant="rectangular" height={200} />
          <Box
            sx={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              px: 2,
              py: 1.5,
              bgcolor: 'rgba(0, 0, 0, 0.35)',
            }}
          >
            <Skeleton variant="text" width="60%" height={28} sx={{ bgcolor: 'rgba(255,255,255,0.25)' }} />
          </Box>
        </Box>
      </Card>
    </Grid>
  ));

  return (
    <Box sx={{ position: 'relative', minHeight: '60vh' }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <Typography variant="h4" component="h1" sx={{ fontWeight: 700 }}>
          相册
        </Typography>
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 3 }} action={<Button onClick={fetchAlbums}>重试</Button>}>
          {error}
        </Alert>
      )}

      {isLoading ? (
        <Grid container spacing={3}>
          {skeletonCards}
        </Grid>
      ) : albums.length === 0 ? (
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
          <AlbumIcon sx={{ fontSize: 64, color: 'action.disabled', mb: 2 }} />
          <Typography variant="h6" color="text.secondary" gutterBottom>
            还没有相册
          </Typography>
          <Typography variant="body2" color="text.secondary">
            点击右下角 + 创建第一个相册
          </Typography>
        </Box>
      ) : (
        <Grid container spacing={3}>
          {albums.map((album, index) => (
            <Grid key={album.id} item xs={12} sm={6} md={4} lg={3} xl={2}>
              <Card
                sx={{
                  position: 'relative',
                  borderRadius: 1,
                  overflow: 'hidden',
                  transition: 'transform 0.2s ease, box-shadow 0.2s ease',
                  '&:hover': {
                    transform: 'translateY(-4px) scale(1.01)',
                    boxShadow: '0 12px 28px rgba(0,0,0,0.12)',
                  },
                }}
              >
                <CardActionArea onClick={() => navigate(`/albums/${album.id}`)}>
                  <Box sx={{ position: 'relative', height: 200 }}>
                    {album.coverUrl && !failedCovers.has(album.id) ? (
                      <CardMedia
                        component="img"
                        image={album.coverUrl}
                        alt={album.name}
                        onError={() =>
                          setFailedCovers((prev) => new Set(prev).add(album.id))
                        }
                        sx={{ height: 200, objectFit: 'cover' }}
                      />
                    ) : (
                      <CardMedia
                        component="div"
                        sx={{
                          height: 200,
                          background: GRADIENTS[index % GRADIENTS.length],
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Typography variant="h3" sx={{ color: 'rgba(255,255,255,0.35)', fontWeight: 800 }}>
                          {album.name.charAt(0).toUpperCase()}
                        </Typography>
                      </CardMedia>
                    )}
                    <Box
                      sx={{
                        position: 'absolute',
                        left: 0,
                        right: 0,
                        bottom: 0,
                        pl: 2,
                        pr: 0.5,
                        py: 0.75,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 0.5,
                        bgcolor: 'rgba(0, 0, 0, 0.45)',
                        backdropFilter: 'blur(6px)',
                      }}
                    >
                      <Typography
                        variant="h6"
                        noWrap
                        title={album.name}
                        sx={{ color: 'common.white', fontWeight: 600, flex: 1, minWidth: 0 }}
                      >
                        {album.name}
                      </Typography>
                      <IconButton
                        aria-label={`${album.name} 操作`}
                        onClick={(event) => openMenu(event, album)}
                        size="small"
                        sx={{
                          color: 'common.white',
                          flexShrink: 0,
                          '&:hover': {
                            bgcolor: 'rgba(255, 255, 255, 0.12)',
                          },
                        }}
                      >
                        <MoreVertIcon fontSize="small" />
                      </IconButton>
                    </Box>
                  </Box>
                </CardActionArea>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}

      <Fab
        color="primary"
        aria-label="create album"
        onClick={() => setCreateDialogOpen(true)}
        sx={{
          position: 'fixed',
          bottom: { xs: 88, md: 32 },
          right: { xs: 16, md: 32 },
          zIndex: theme.zIndex.speedDial,
        }}
      >
        <AddIcon />
      </Fab>

      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={closeMenu}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <MenuItem
          onClick={() => menuAlbum && startRename(menuAlbum)}
          disabled={!menuAlbum}
        >
          <ListItemIcon>
            <EditIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText primary="重命名" />
        </MenuItem>
        <MenuItem
          onClick={() => menuAlbum && startSetCover(menuAlbum)}
          disabled={!menuAlbum}
        >
          <ListItemIcon>
            <ImageIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText primary="设置封面" />
        </MenuItem>
        <MenuItem
          onClick={() => menuAlbum && startDelete(menuAlbum)}
          disabled={!menuAlbum}
          sx={{ color: 'error.main' }}
        >
          <ListItemIcon>
            <DeleteIcon fontSize="small" color="error" />
          </ListItemIcon>
          <ListItemText primary="删除" />
        </MenuItem>
      </Menu>

      <Dialog open={createDialogOpen} onClose={handleCloseCreate} fullWidth maxWidth="sm">
        <DialogTitle>创建相册</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            margin="dense"
            label="相册名称"
            fullWidth
            value={newAlbumName}
            onChange={(e) => setNewAlbumName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                void handleCreate();
              }
            }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={handleCloseCreate} disabled={isCreating}>
            取消
          </Button>
          <Button
            onClick={() => void handleCreate()}
            variant="contained"
            disabled={isCreating || !newAlbumName.trim()}
          >
            创建
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={renameDialogOpen} onClose={() => setRenameDialogOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>重命名相册</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            margin="dense"
            label="相册名称"
            fullWidth
            value={renameName}
            onChange={(e) => setRenameName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                void handleRename();
              }
            }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRenameDialogOpen(false)} disabled={isRenaming}>
            取消
          </Button>
          <Button
            onClick={() => void handleRename()}
            variant="contained"
            disabled={isRenaming || !renameName.trim() || renameName.trim() === renameAlbum?.name}
          >
            保存
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={deleteDialogOpen}
        onClose={() => setDeleteDialogOpen(false)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>确认删除相册</DialogTitle>
        <DialogContent>
          <Typography gutterBottom>
            确定要删除相册 <strong>{albumToDelete?.name}</strong> 吗？
          </Typography>
          <Typography color="error" variant="body2">
            相册内资源将变为未分类/孤儿资源，此操作无法撤销。
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteDialogOpen(false)} disabled={isDeleting}>
            取消
          </Button>
          <Button
            onClick={() => void handleDelete()}
            variant="contained"
            color="error"
            disabled={isDeleting}
          >
            删除
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={coverDialogOpen}
        onClose={() => setCoverDialogOpen(false)}
        fullWidth
        maxWidth="md"
        fullScreen={isXs}
      >
        <DialogTitle>设置封面</DialogTitle>
        <DialogContent>
          <ToggleButtonGroup
            exclusive
            size="small"
            value={coverMode}
            onChange={(_, value: 'single' | 'template' | null) => {
              if (value) setCoverMode(value);
            }}
            sx={{ mb: 2, mt: 0.5 }}
          >
            <ToggleButton value="single">单图</ToggleButton>
            <ToggleButton value="template">模版拼图</ToggleButton>
          </ToggleButtonGroup>

          {coverLoading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
              <CircularProgress />
            </Box>
          ) : coverMode === 'template' ? (
            coverTemplates.length === 0 ? (
              <Box sx={{ textAlign: 'center', py: 6 }}>
                <Typography color="text.secondary">
                  暂无封面模版，请管理员在「系统管理 → 封面模版」中创建。
                </Typography>
              </Box>
            ) : (
              <Stack spacing={2}>
                <Typography variant="body2" color="text.secondary">
                  先选择模版，再按槽位顺序点选图片（需选满 {templateSlotCount || '—'} 张）。
                </Typography>
                <Grid container spacing={1.5}>
                  {coverTemplates.map((tpl) => (
                    <Grid key={tpl.id} item xs={6} sm={4} md={3}>
                      <Card
                        variant="outlined"
                        sx={{
                          outline: selectedTemplateId === tpl.id ? `2px solid ${theme.palette.primary.main}` : 'none',
                        }}
                      >
                        <CardActionArea
                          onClick={() => {
                            setSelectedTemplateId(tpl.id);
                            setSelectedTemplateAssetIds([]);
                          }}
                          sx={{ p: 1.5, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}
                        >
                          <CoverLayoutPreview gridSize={tpl.gridSize} slots={tpl.slots} size={96} />
                          <Typography variant="caption" noWrap sx={{ width: '100%', textAlign: 'center' }}>
                            {tpl.name} · {tpl.slots.length} 图
                          </Typography>
                        </CardActionArea>
                      </Card>
                    </Grid>
                  ))}
                </Grid>

                {selectedTemplate && (
                  <>
                    <Typography variant="subtitle2">
                      已选 {selectedTemplateAssetIds.length} / {selectedTemplate.slots.length}
                    </Typography>
                    {coverAssets.length === 0 ? (
                      <Typography color="text.secondary">该相册暂无可用资源</Typography>
                    ) : (
                      <Grid container spacing={2}>
                        {coverAssets.map((asset) => {
                          const order = selectedTemplateAssetIds.indexOf(asset.id);
                          return (
                            <Grid key={asset.id} item xs={4} sm={3} md={2}>
                              <Card
                                sx={{
                                  borderRadius: 1,
                                  overflow: 'hidden',
                                  outline:
                                    order >= 0 ? `2px solid ${theme.palette.primary.main}` : 'none',
                                  position: 'relative',
                                }}
                              >
                                <CardActionArea onClick={() => toggleTemplateAsset(asset.id)}>
                                  <CardMedia
                                    component="img"
                                    image={getThumbnailUrl(asset.id)}
                                    alt={asset.filename}
                                    sx={{ height: 120, objectFit: 'cover' }}
                                  />
                                  {order >= 0 && (
                                    <Box
                                      sx={{
                                        position: 'absolute',
                                        top: 6,
                                        left: 6,
                                        width: 24,
                                        height: 24,
                                        borderRadius: '50%',
                                        bgcolor: 'primary.main',
                                        color: 'primary.contrastText',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        typography: 'caption',
                                        fontWeight: 700,
                                      }}
                                    >
                                      {order + 1}
                                    </Box>
                                  )}
                                  <CardContent sx={{ p: 1 }}>
                                    <Typography variant="caption" noWrap display="block" title={asset.filename}>
                                      {asset.filename}
                                    </Typography>
                                  </CardContent>
                                </CardActionArea>
                              </Card>
                            </Grid>
                          );
                        })}
                      </Grid>
                    )}
                  </>
                )}
              </Stack>
            )
          ) : coverAssets.length === 0 ? (
            <Box sx={{ textAlign: 'center', py: 6 }}>
              <ImageIcon sx={{ fontSize: 48, color: 'action.disabled', mb: 1 }} />
              <Typography color="text.secondary">该相册暂无可用资源</Typography>
            </Box>
          ) : (
            <Grid container spacing={2} sx={{ mt: 0.5 }}>
              {coverAssets.map((asset) => (
                <Grid key={asset.id} item xs={4} sm={3} md={2}>
                  <Card
                    sx={{
                      borderRadius: 1,
                      overflow: 'hidden',
                      outline: (theme) =>
                        selectedCoverAssetId === asset.id ? `2px solid ${theme.palette.primary.main}` : 'none',
                    }}
                  >
                    <CardActionArea onClick={() => setSelectedCoverAssetId(asset.id)}>
                      <CardMedia
                        component="img"
                        image={getThumbnailUrl(asset.id)}
                        alt={asset.filename}
                        sx={{ height: 120, objectFit: 'cover' }}
                      />
                      <CardContent sx={{ p: 1 }}>
                        <Typography variant="caption" noWrap display="block" title={asset.filename}>
                          {asset.filename}
                        </Typography>
                      </CardContent>
                    </CardActionArea>
                  </Card>
                </Grid>
              ))}
            </Grid>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCoverDialogOpen(false)} disabled={isSettingCover}>
            取消
          </Button>
          <Button
            onClick={() => void handleSetCover()}
            variant="contained"
            disabled={
              isSettingCover ||
              coverLoading ||
              (coverMode === 'single'
                ? !selectedCoverAssetId
                : !selectedTemplateId || selectedTemplateAssetIds.length !== templateSlotCount)
            }
          >
            设为封面
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
