import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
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
  TextField,
  Typography,
} from '@mui/material';
import { apiRequest, ApiError } from '@/services/api';

export interface Album {
  id: string;
  name: string;
  relativePath: string;
  coverAssetId: string | null;
  createdAt: string;
}

const GRADIENTS = [
  'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
  'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
  'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
  'linear-gradient(135deg, #43e97b 0%, #38f9d7 100%)',
  'linear-gradient(135deg, #fa709a 0%, #fee140 100%)',
  'linear-gradient(135deg, #30cfd0 0%, #330867 100%)',
];

export function AlbumList(): React.JSX.Element {
  const navigate = useNavigate();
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
        setError('Failed to load albums');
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
        setError('Failed to create album');
      }
    } finally {
      setIsCreating(false);
    }
  };

  const handleClose = () => {
    setDialogOpen(false);
    setNewAlbumName('');
  };

  if (isLoading) {
    return (
      <Grid container justifyContent="center" sx={{ mt: 4 }}>
        <CircularProgress />
      </Grid>
    );
  }

  return (
    <Box sx={{ position: 'relative' }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
        <Typography variant="h4" component="h1" gutterBottom>
          Albums
        </Typography>
        <Fab color="primary" aria-label="create album" onClick={() => setDialogOpen(true)}>
          +
        </Fab>
      </Box>
      {error && (
        <Typography color="error" sx={{ mb: 2 }}>
          {error}
        </Typography>
      )}
      {albums.length === 0 ? (
        <Box sx={{ textAlign: 'center', mt: 8 }}>
          <Typography variant="h6" color="text.secondary" gutterBottom>
            还没有相册
          </Typography>
          <Typography variant="body1" color="text.secondary">
            点击右上角创建第一个相册
          </Typography>
        </Box>
      ) : (
        <Grid container spacing={3}>
          {albums.map((album, index) => (
            <Grid key={album.id} xs={12} sm={6} md={4} lg={3}>
              <Card>
                <CardActionArea onClick={() => navigate(`/albums/${album.id}`)}>
                  <CardMedia
                    component="div"
                    sx={{
                      height: 160,
                      background: GRADIENTS[index % GRADIENTS.length],
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Typography variant="caption" sx={{ color: 'white', opacity: 0.9 }}>
                      No cover
                    </Typography>
                  </CardMedia>
                  <CardContent>
                    <Typography variant="h6" noWrap>
                      {album.name}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" noWrap>
                      {album.relativePath}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {new Date(album.createdAt).toLocaleDateString()}
                    </Typography>
                  </CardContent>
                </CardActionArea>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}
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
