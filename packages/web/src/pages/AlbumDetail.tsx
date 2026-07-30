import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Box,
  Card,
  CardContent,
  CardMedia,
  CircularProgress,
  Fab,
  Grid,
  Typography,
} from '@mui/material';
import { apiRequest, ApiError } from '@/services/api';
import { UploadDialog } from '@/components/UploadDialog';
import type { Album } from './AlbumList';

export interface Asset {
  id: string;
  filename: string;
  mimeType: string;
  relativePath: string;
}

export function AlbumDetail(): React.JSX.Element {
  const { id } = useParams<{ id: string }>();
  const [album, setAlbum] = useState<Album | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const fetchData = useCallback(async () => {
    if (!id) {
      setError('Album ID is missing');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const [albumData, assetsData] = await Promise.all([
        apiRequest<Album>('GET', `/albums/${id}`),
        apiRequest<Asset[]>('GET', `/albums/${id}/assets`),
      ]);
      setAlbum(albumData);
      setAssets(assetsData);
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

  const getThumbnailUrl = (assetId: string): string => {
    return `/api/assets/${assetId}/thumbnail`;
  };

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

      <Typography variant="h5" component="h2" gutterBottom sx={{ mt: 4 }}>
        Assets
      </Typography>
      {assets.length === 0 ? (
        <Typography color="text.secondary">No assets in this album.</Typography>
      ) : (
        <Grid container spacing={2}>
          {assets.map((asset) => (
            <Grid key={asset.id} xs={12} sm={6} md={4} lg={3}>
              <Card>
                <CardMedia
                  component={asset.mimeType.startsWith('video/') ? 'div' : 'img'}
                  image={asset.mimeType.startsWith('video/') ? undefined : getThumbnailUrl(asset.id)}
                  sx={{
                    height: 160,
                    backgroundColor: 'grey.300',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {asset.mimeType.startsWith('video/') && (
                    <Typography variant="caption" color="text.secondary">
                      Video
                    </Typography>
                  )}
                </CardMedia>
                <CardContent>
                  <Typography variant="body2" noWrap>
                    {asset.filename}
                  </Typography>
                </CardContent>
              </Card>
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
    </Box>
  );
}
