import { useState } from 'react';
import {
  Card,
  CardActionArea,
  CardContent,
  Box,
  Typography,
} from '@mui/material';
import { Collections as CollectionsIcon } from '@mui/icons-material';
import { getAlbumCoverUrl, type Album } from '@/services/api';

interface SeriesCardProps {
  series: Album;
  onClick?: () => void;
}

export function SeriesCard({ series, onClick }: SeriesCardProps): React.JSX.Element {
  const [imgError, setImgError] = useState(false);
  const coverSrc = series.coverUrl ?? (series.coverAssetId ? getAlbumCoverUrl(series.id) : null);
  const count = series.assetCount ?? 0;

  return (
    <Card
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 1,
        overflow: 'hidden',
        boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
        transition: 'box-shadow 0.2s ease, transform 0.2s ease',
        '&:hover': {
          boxShadow: '0 8px 20px rgba(0,0,0,0.1)',
          transform: 'translateY(-2px)',
        },
      }}
    >
      <CardActionArea
        onClick={onClick}
        sx={{
          flexGrow: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'stretch',
          justifyContent: 'flex-start',
        }}
      >
        <Box sx={{ p: 0.5 }}>
          <Box
            sx={{
              position: 'relative',
              width: '100%',
              aspectRatio: '4 / 3',
              bgcolor: 'grey.200',
              overflow: 'hidden',
              borderRadius: 0.5,
            }}
          >
          {coverSrc && !imgError ? (
            <Box
              component="img"
              src={coverSrc}
              alt={series.name}
              onError={() => setImgError(true)}
              sx={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : (
            <Box
              sx={{
                width: '100%',
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                bgcolor: 'grey.300',
              }}
            >
              <CollectionsIcon sx={{ fontSize: 40, color: 'grey.600' }} />
            </Box>
          )}
          </Box>
        </Box>
        <CardContent sx={{ width: '100%', py: 1.5, px: 2 }}>
          <Typography variant="body2" noWrap title={series.name} sx={{ fontWeight: 500 }}>
            {series.name}
          </Typography>
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.25 }}>
            作品集 · {count} 项
          </Typography>
        </CardContent>
      </CardActionArea>
    </Card>
  );
}
