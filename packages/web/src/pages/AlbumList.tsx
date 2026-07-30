import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Card,
  CardActionArea,
  CardContent,
  CardMedia,
  CircularProgress,
  Grid,
  Typography,
} from '@mui/material';
import { apiRequest, ApiError } from '@/services/api';

export interface Album {
  id: string;
  name: string;
  relativePath: string;
  coverAssetId: string | null;
}

export function AlbumList(): React.JSX.Element {
  const navigate = useNavigate();
  const [albums, setAlbums] = useState<Album[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchAlbums = async () => {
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

    void fetchAlbums();
  }, []);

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
    <>
      <Typography variant="h4" component="h1" gutterBottom>
        Albums
      </Typography>
      <Grid container spacing={3}>
        {albums.map((album) => (
          <Grid key={album.id} xs={12} sm={6} md={4} lg={3}>
            <Card>
              <CardActionArea onClick={() => navigate(`/albums/${album.id}`)}>
                <CardMedia
                  component="div"
                  sx={{
                    height: 160,
                    backgroundColor: 'grey.300',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Typography variant="caption" color="text.secondary">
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
                </CardContent>
              </CardActionArea>
            </Card>
          </Grid>
        ))}
      </Grid>
    </>
  );
}
