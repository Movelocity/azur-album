import { useEffect, useCallback, useRef, useState } from 'react';
import {
  Box,
  Chip,
  IconButton,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import {
  Close as CloseIcon,
  ChevronLeft as ChevronLeftIcon,
  ChevronRight as ChevronRightIcon,
  Download as DownloadIcon,
} from '@mui/icons-material';
import { getDownloadUrl, triggerDownload } from '@/services/api';
import { TagManager } from './TagManager';
import type { Asset } from '@/pages/AlbumDetail';

interface MediaLightboxProps {
  assets: Asset[];
  currentIndex: number;
  onClose: () => void;
  onChangeIndex: (index: number) => void;
  onTagsChange?: (assetId: string, tags: Asset['tags']) => void;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / k ** i).toFixed(1))} ${sizes[i]}`;
}

export function MediaLightbox({
  assets,
  currentIndex,
  onClose,
  onChangeIndex,
  onTagsChange,
}: MediaLightboxProps): React.JSX.Element {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const asset = assets[currentIndex];
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex < assets.length - 1;

  const [scale, setScale] = useState(1);
  const mediaRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const pinchStartRef = useRef<{ distance: number; scale: number } | null>(null);

  const goPrev = useCallback(() => {
    if (hasPrev) {
      setScale(1);
      onChangeIndex(currentIndex - 1);
    }
  }, [hasPrev, currentIndex, onChangeIndex]);

  const goNext = useCallback(() => {
    if (hasNext) {
      setScale(1);
      onChangeIndex(currentIndex + 1);
    }
  }, [hasNext, currentIndex, onChangeIndex]);

  const handleDownload = useCallback(() => {
    if (!asset) return;
    void triggerDownload(asset.id, asset.filename);
  }, [asset]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      } else if (event.key === 'ArrowLeft') {
        goPrev();
      } else if (event.key === 'ArrowRight') {
        goNext();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [goPrev, goNext, onClose]);

  if (!asset) {
    return <></>;
  }

  const isVideo = asset.mimeType.startsWith('video/');
  const width = asset.metadata?.width;
  const height = asset.metadata?.height;
  const dimensions = width && height ? `${width} × ${height}` : undefined;

  const getDistance = (touches: React.TouchList): number => {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.sqrt(dx * dx + dy * dy);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      touchStartRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
        time: Date.now(),
      };
    } else if (e.touches.length === 2) {
      pinchStartRef.current = {
        distance: getDistance(e.touches),
        scale,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStartRef.current) {
      e.preventDefault();
      const distance = getDistance(e.touches);
      const ratio = distance / pinchStartRef.current.distance;
      const nextScale = Math.min(Math.max(pinchStartRef.current.scale * ratio, 1), 4);
      setScale(nextScale);
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (pinchStartRef.current) {
      pinchStartRef.current = null;
      if (scale <= 1.05) {
        setScale(1);
      }
      return;
    }
    if (!touchStartRef.current) return;
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (scale > 1.05) return;

    const endX = e.changedTouches[0].clientX;
    const endY = e.changedTouches[0].clientY;
    const diffX = endX - start.x;
    const diffY = endY - start.y;
    const elapsed = Date.now() - start.time;

    if (Math.abs(diffX) > Math.abs(diffY) && Math.abs(diffX) > 50 && elapsed < 500) {
      if (diffX < 0) {
        goNext();
      } else {
        goPrev();
      }
    }
  };

  return (
    <Box
      onClick={onClose}
      sx={{
        position: 'fixed',
        inset: 0,
        zIndex: theme.zIndex.modal + 10,
        bgcolor: 'rgba(0, 0, 0, 0.95)',
        display: 'flex',
        flexDirection: 'column',
      }}
      role="dialog"
      aria-modal="true"
      aria-label="media lightbox"
    >
      {/* Top bar */}
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        sx={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          zIndex: 2,
          p: { xs: 1, md: 2 },
          color: '#fff',
        }}
      >
        <Typography
          variant="body1"
          noWrap
          sx={{
            maxWidth: { xs: '70%', md: '60%' },
            textShadow: '0 1px 4px rgba(0,0,0,0.6)',
            fontWeight: 500,
          }}
        >
          {asset.filename}
        </Typography>
        <Stack direction="row" spacing={1}>
          <IconButton
            aria-label="download"
            onClick={(e) => {
              e.stopPropagation();
              handleDownload();
            }}
            sx={{
              color: '#fff',
              bgcolor: 'rgba(255,255,255,0.12)',
              '&:hover': { bgcolor: 'rgba(255,255,255,0.25)' },
            }}
          >
            <DownloadIcon />
          </IconButton>
          <IconButton
            aria-label="close"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            sx={{
              color: '#fff',
              bgcolor: 'rgba(255,255,255,0.12)',
              '&:hover': { bgcolor: 'rgba(255,255,255,0.25)' },
            }}
          >
            <CloseIcon />
          </IconButton>
        </Stack>
      </Stack>

      {/* Navigation arrows */}
      {!isMobile && hasPrev && (
        <IconButton
          aria-label="previous"
          onClick={(e) => {
            e.stopPropagation();
            goPrev();
          }}
          sx={{
            position: 'absolute',
            left: 16,
            top: '50%',
            transform: 'translateY(-50%)',
            zIndex: 2,
            color: '#fff',
            bgcolor: 'rgba(255,255,255,0.12)',
            '&:hover': { bgcolor: 'rgba(255,255,255,0.25)' },
          }}
        >
          <ChevronLeftIcon sx={{ fontSize: 40 }} />
        </IconButton>
      )}
      {!isMobile && hasNext && (
        <IconButton
          aria-label="next"
          onClick={(e) => {
            e.stopPropagation();
            goNext();
          }}
          sx={{
            position: 'absolute',
            right: 16,
            top: '50%',
            transform: 'translateY(-50%)',
            zIndex: 2,
            color: '#fff',
            bgcolor: 'rgba(255,255,255,0.12)',
            '&:hover': { bgcolor: 'rgba(255,255,255,0.25)' },
          }}
        >
          <ChevronRightIcon sx={{ fontSize: 40 }} />
        </IconButton>
      )}

      {/* Main content */}
      <Stack
        onClick={(e) => e.stopPropagation()}
        direction={{ xs: 'column', md: 'row' }}
        spacing={{ xs: 1, md: 2 }}
        sx={{
          flexGrow: 1,
          width: '100%',
          height: '100%',
          p: { xs: 7, md: 2 },
          pt: { xs: 8, md: 2 },
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        <Box
          ref={mediaRef}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          sx={{
            flex: 1,
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 0,
            touchAction: scale > 1 ? 'none' : 'pan-y',
          }}
        >
          {isVideo ? (
            <Box
              component="video"
              src={getDownloadUrl(asset.id)}
              controls
              autoPlay
              sx={{
                maxWidth: '100%',
                maxHeight: { xs: '70vh', md: '90vh' },
                objectFit: 'contain',
              }}
            />
          ) : (
            <Box
              component="img"
              src={getDownloadUrl(asset.id)}
              alt={asset.filename}
              onClick={(e) => e.stopPropagation()}
              sx={{
                maxWidth: '100%',
                maxHeight: { xs: '70vh', md: '90vh' },
                objectFit: 'contain',
                transform: `scale(${scale})`,
                transition: 'transform 0.2s ease',
                cursor: scale > 1 ? 'grab' : 'default',
              }}
            />
          )}
        </Box>

        {!isMobile && (
          <Box
            sx={{
              width: 300,
              color: '#fff',
              bgcolor: 'rgba(255,255,255,0.08)',
              borderRadius: 3,
              p: 3,
              flexShrink: 0,
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
          >
            <Typography variant="h6" gutterBottom>
              {asset.filename}
            </Typography>
            <Typography variant="body2" color="rgba(255,255,255,0.7)" gutterBottom>
              {formatBytes(asset.fileSize)}
              {dimensions ? ` · ${dimensions}` : ''}
            </Typography>
            <Typography variant="body2" color="rgba(255,255,255,0.7)" gutterBottom>
              上传于 {new Date(asset.createdAt).toLocaleString('zh-CN')}
            </Typography>
            <Box sx={{ mt: 2 }}>
              <TagManager
                assetId={asset.id}
                tags={asset.tags ?? []}
                onChange={(updatedTags) => {
                  onTagsChange?.(asset.id, updatedTags);
                }}
              />
            </Box>
          </Box>
        )}
      </Stack>

      {/* Mobile bottom bar */}
      {isMobile && (
        <Box
          sx={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            zIndex: 2,
            p: 2,
            color: '#fff',
            bgcolor: 'rgba(0,0,0,0.6)',
            backdropFilter: 'blur(4px)',
          }}
        >
          <Typography variant="body2" color="rgba(255,255,255,0.8)" gutterBottom>
            {formatBytes(asset.fileSize)}
            {dimensions ? ` · ${dimensions}` : ''} · {new Date(asset.createdAt).toLocaleString('zh-CN')}
          </Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mb: 1 }}>
            {asset.tags?.map((tag) => (
              <Chip
                key={tag.id}
                label={tag.name}
                size="small"
                sx={{
                  bgcolor: tag.color ?? 'rgba(255,255,255,0.2)',
                  color: tag.color ? '#fff' : 'inherit',
                }}
              />
            ))}
          </Box>
          <TagManager
            assetId={asset.id}
            tags={asset.tags ?? []}
            onChange={(updatedTags) => {
              onTagsChange?.(asset.id, updatedTags);
            }}
          />
        </Box>
      )}
    </Box>
  );
}
