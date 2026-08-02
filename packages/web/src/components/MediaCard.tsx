import { useState } from 'react';
import {
  Card,
  CardActionArea,
  CardContent,
  Box,
  Checkbox,
  IconButton,
  Tooltip,
  Typography,
} from '@mui/material';
import { PlayArrow as PlayIcon, Visibility as VisibilityIcon } from '@mui/icons-material';
import { getThumbnailUrl } from '@/services/api';
import { formatBytes } from '@/utils/formatBytes';
import type { Asset } from '@/pages/AlbumDetail';

interface MediaCardProps {
  asset: Asset;
  onClick?: () => void;
  onQuickBrowse?: () => void;
  onToggleSelection?: () => void;
  selected?: boolean;
  selectionMode?: boolean;
}

export function MediaCard({
  asset,
  onClick,
  onQuickBrowse,
  onToggleSelection,
  selected = false,
  selectionMode = false,
}: MediaCardProps): React.JSX.Element {
  const [imgError, setImgError] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const isVideo = asset.mimeType.startsWith('video/');
  const showOverlay = imgError || isVideo;

  return (
    <Card
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 1,
        overflow: 'hidden',
        boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
        outline: selectionMode && selected ? '2px solid' : 'none',
        outlineColor: 'primary.main',
        outlineOffset: selectionMode && selected ? '-2px' : 0,
        transition: 'box-shadow 0.2s ease, transform 0.2s ease',
        '&:hover': {
          boxShadow: '0 8px 20px rgba(0,0,0,0.1)',
          transform: 'translateY(-2px)',
          '& .quick-browse-btn': {
            opacity: 1,
          },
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
            {selectionMode && (
              <Box
                sx={{
                  position: 'absolute',
                  top: 8,
                  left: 8,
                  zIndex: 2,
                  bgcolor: 'rgba(255,255,255,0.9)',
                  borderRadius: '50%',
                  minWidth: 44,
                  minHeight: 44,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <Checkbox
                  checked={selected}
                  onChange={(e) => {
                    e.stopPropagation();
                    onToggleSelection?.();
                  }}
                  size="small"
                  sx={{ p: 0.5 }}
                  inputProps={{ 'aria-label': `select ${asset.filename}` }}
                />
              </Box>
            )}
            {!selectionMode && onQuickBrowse && (
              <Tooltip title="快速浏览">
                <IconButton
                  className="quick-browse-btn"
                  aria-label="快速浏览"
                  size="small"
                  onClick={(e) => {
                    e.stopPropagation();
                    onQuickBrowse();
                  }}
                  sx={{
                    position: 'absolute',
                    top: 8,
                    right: 8,
                    zIndex: 2,
                    opacity: 0,
                    transition: 'opacity 0.2s ease',
                    bgcolor: 'rgba(255,255,255,0.9)',
                    boxShadow: '0 1px 4px rgba(0,0,0,0.15)',
                    '&:hover': {
                      bgcolor: 'rgba(255,255,255,1)',
                    },
                  }}
                >
                  <VisibilityIcon sx={{ fontSize: 18 }} />
                </IconButton>
              </Tooltip>
            )}
            {!imgError && (
              <Box
                component="img"
                src={getThumbnailUrl(asset.id)}
                alt={asset.filename}
                loading="lazy"
                onError={() => setImgError(true)}
                onLoad={() => setLoaded(true)}
                sx={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  opacity: loaded ? 1 : 0,
                  filter: loaded ? 'none' : 'blur(8px)',
                  transition: 'opacity 0.3s ease, filter 0.3s ease',
                }}
              />
            )}
            {!loaded && !imgError && (
              <Box
                sx={{
                  position: 'absolute',
                  inset: 0,
                  bgcolor: 'grey.300',
                  animation: 'pulse 1.5s ease-in-out infinite',
                  '@keyframes pulse': {
                    '0%': { opacity: 0.6 },
                    '50%': { opacity: 1 },
                    '100%': { opacity: 0.6 },
                  },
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
                  bgcolor: imgError ? 'rgba(0,0,0,0.12)' : 'rgba(0,0,0,0.35)',
                }}
              >
                {isVideo && (
                  <Box
                    sx={{
                      width: 56,
                      height: 56,
                      borderRadius: '50%',
                      bgcolor: 'rgba(255,255,255,0.9)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
                    }}
                  >
                    <PlayIcon sx={{ color: 'text.primary', fontSize: 32, ml: 0.5 }} />
                  </Box>
                )}
              </Box>
            )}
          </Box>
        </Box>
        <CardContent sx={{ width: '100%', py: 1.5, px: 2 }}>
          <Typography variant="body2" noWrap title={asset.filename} sx={{ fontWeight: 500 }}>
            {asset.filename}
          </Typography>
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.25 }}>
            {formatBytes(asset.fileSize)} · {new Date(asset.createdAt).toLocaleDateString('zh-CN')}
          </Typography>
        </CardContent>
      </CardActionArea>
    </Card>
  );
}
