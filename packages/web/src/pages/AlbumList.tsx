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
  TextField,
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
import {
  apiRequest,
  ApiError,
  updateAlbum,
  deleteAlbum,
  getThumbnailUrl,
  type Album,
  type Asset,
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

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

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
    setCoverDialogOpen(true);
    setCoverLoading(true);
    closeMenu();
    try {
      const rows = await apiRequest<Asset[]>('GET', `/albums/${album.id}/assets`);
      setCoverAssets(rows);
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

  const handleSetCover = async () => {
    if (!coverAlbum) return;
    setIsSettingCover(true);
    try {
      await updateAlbum(coverAlbum.id, { coverAssetId: selectedCoverAssetId });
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
    <Grid key={index} item xs={12} sm={6} md={4} lg={4}>
      <Card sx={{ borderRadius: 1, overflow: 'hidden' }}>
        <Skeleton variant="rectangular" height={200} />
        <CardContent sx={{ p: 2.5 }}>
          <Skeleton variant="text" width="60%" height={28} />
          <Skeleton variant="text" width="40%" />
        </CardContent>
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
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            点击右下角 + 创建第一个相册
          </Typography>
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreateDialogOpen(true)}>
            创建相册
          </Button>
        </Box>
      ) : (
        <Grid container spacing={3}>
          {albums.map((album, index) => (
            <Grid key={album.id} item xs={12} sm={6} md={4} lg={4}>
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
                <IconButton
                  aria-label={`${album.name} 操作`}
                  onClick={(event) => openMenu(event, album)}
                  sx={{
                    position: 'absolute',
                    top: 8,
                    right: 8,
                    zIndex: 1,
                    color: 'common.white',
                    bgcolor: 'rgba(0, 0, 0, 0.35)',
                    '&:hover': {
                      bgcolor: 'rgba(0, 0, 0, 0.5)',
                    },
                  }}
                >
                  <MoreVertIcon />
                </IconButton>

                <CardActionArea onClick={() => navigate(`/albums/${album.id}`)}>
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
                  <CardContent sx={{ p: 2.5 }}>
                    <Typography variant="h6" noWrap title={album.name}>
                      {album.name}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" noWrap title={album.relativePath}>
                      {album.relativePath}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                      {formatDate(album.createdAt)}
                      {typeof album.assetCount === 'number' && ` · ${album.assetCount} 个文件`}
                    </Typography>
                  </CardContent>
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
          <ListItemText primary="设为封面" />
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
        <DialogTitle>选择封面</DialogTitle>
        <DialogContent>
          {coverLoading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
              <CircularProgress />
            </Box>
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
            disabled={isSettingCover || !selectedCoverAssetId || coverLoading}
          >
            设为封面
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
