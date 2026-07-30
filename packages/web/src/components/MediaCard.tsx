import { useState } from 'react';
import {
  Card,
  CardActionArea,
  CardContent,
  Box,
  Typography,
} from '@mui/material';
import { getThumbnailUrl } from '@/services/api';
import type { Asset } from '@/pages/AlbumDetail';

interface MediaCardProps {
  asset: Asset;
  onClick?: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / k ** i).toFixed(1))} ${sizes[i]}`;
}

function PlayIcon(props: React.SVGProps<SVGSVGElement>): React.JSX.Element {
  return (
    <svg {...props} viewBox="0 0 24 24" fill="currentColor">
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}

export function MediaCard({ asset, onClick }: MediaCardProps): React.JSX.Element {
  const [imgError, setImgError] = useState(false);
  const isVideo = asset.mimeType.startsWith('video/');
  const showOverlay = imgError || isVideo;

  return (
    <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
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
        <Box
          sx={{
            position: 'relative',
            width: '100%',
            aspectRatio: '4 / 3',
            bgcolor: 'grey.200',
            overflow: 'hidden',
          }}
        >
          {!imgError && (
            <Box
              component="img"
              src={getThumbnailUrl(asset.id)}
              alt={asset.filename}
              loading="lazy"
              onError={() => setImgError(true)}
              sx={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
              }}
            />
          )}
          {showOverlay && (
            <Box
              sx={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                bgcolor: imgError ? 'rgba(0,0,0,0.12)' : 'rgba(0,0,0,0.24)',
              }}
            >
              <PlayIcon
                style={{
                  width: 48,
                  height: 48,
                  color: '#fff',
                  filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.5))',
                }}
              />
            </Box>
          )}
        </Box>
        <CardContent sx={{ width: '100%' }}>
          <Typography variant="body2" noWrap title={asset.filename}>
            {asset.filename}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {formatBytes(asset.fileSize)} · {new Date(asset.createdAt).toLocaleDateString()}
          </Typography>
        </CardContent>
      </CardActionArea>
    </Card>
  );
}
