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
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Fab,
  Grid,
  Skeleton,
  TextField,
  Typography,
  useTheme,
} from '@mui/material';
import { Add as AddIcon, PhotoLibrary as AlbumIcon } from '@mui/icons-material';
import { apiRequest, ApiError } from '@/services/api';

export interface Album {
  id: string;
  name: string;
  relativePath: string;
  coverAssetId: string | null;
  coverUrl?: string | null;
  createdAt: string;
  assetCount?: number;
}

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
  const [albums, setAlbums] = useState<Album[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [newAlbumName, setNewAlbumName] = useState('');
  const [isCreating, setIsCreating] = useState(false);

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
      setDialogOpen(false);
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

  const handleClose = () => {
    setDialogOpen(false);
    setNewAlbumName('');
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
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setDialogOpen(true)}>
            创建相册
          </Button>
        </Box>
      ) : (
        <Grid container spacing={3}>
          {albums.map((album, index) => (
            <Grid key={album.id} item xs={12} sm={6} md={4} lg={4}>
              <Card
                sx={{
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
                  {album.coverUrl ? (
                    <CardMedia
                      component="img"
                      image={album.coverUrl}
                      alt={album.name}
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
        onClick={() => setDialogOpen(true)}
        sx={{
          position: 'fixed',
          bottom: { xs: 88, md: 32 },
          right: { xs: 16, md: 32 },
          zIndex: theme.zIndex.speedDial,
        }}
      >
        <AddIcon />
      </Fab>

      <Dialog open={dialogOpen} onClose={handleClose} fullWidth maxWidth="sm">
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
          <Button onClick={handleClose} disabled={isCreating}>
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
    </Box>
  );
}
