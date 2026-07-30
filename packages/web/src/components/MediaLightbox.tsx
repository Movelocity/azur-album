import { useEffect, useCallback } from 'react';
import {
  Box,
  IconButton,
  Stack,
  Typography,
} from '@mui/material';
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

function CloseIcon(props: React.SVGProps<SVGSVGElement>): React.JSX.Element {
  return (
    <svg {...props} viewBox="0 0 24 24" fill="currentColor">
      <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
    </svg>
  );
}

function ChevronLeftIcon(props: React.SVGProps<SVGSVGElement>): React.JSX.Element {
  return (
    <svg {...props} viewBox="0 0 24 24" fill="currentColor">
      <path d="M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z" />
    </svg>
  );
}

function ChevronRightIcon(props: React.SVGProps<SVGSVGElement>): React.JSX.Element {
  return (
    <svg {...props} viewBox="0 0 24 24" fill="currentColor">
      <path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z" />
    </svg>
  );
}

function DownloadIcon(props: React.SVGProps<SVGSVGElement>): React.JSX.Element {
  return (
    <svg {...props} viewBox="0 0 24 24" fill="currentColor">
      <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" />
    </svg>
  );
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
  const asset = assets[currentIndex];
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex < assets.length - 1;

  const goPrev = useCallback(() => {
    if (hasPrev) {
      onChangeIndex(currentIndex - 1);
    }
  }, [hasPrev, currentIndex, onChangeIndex]);

  const goNext = useCallback(() => {
    if (hasNext) {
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

  return (
    <Box
      onClick={onClose}
      sx={{
        position: 'fixed',
        inset: 0,
        zIndex: (theme) => theme.zIndex.modal + 10,
        bgcolor: 'rgba(0, 0, 0, 0.92)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <IconButton
        onClick={onClose}
        sx={{
          position: 'absolute',
          top: 16,
          right: 16,
          color: '#fff',
          bgcolor: 'rgba(255,255,255,0.1)',
          '&:hover': { bgcolor: 'rgba(255,255,255,0.2)' },
        }}
      >
        <CloseIcon style={{ width: 28, height: 28 }} />
      </IconButton>

      <IconButton
        onClick={(e) => {
          e.stopPropagation();
          handleDownload();
        }}
        sx={{
          position: 'absolute',
          top: 16,
          right: 64,
          color: '#fff',
          bgcolor: 'rgba(255,255,255,0.1)',
          '&:hover': { bgcolor: 'rgba(255,255,255,0.2)' },
        }}
      >
        <DownloadIcon style={{ width: 24, height: 24 }} />
      </IconButton>

      {hasPrev && (
        <IconButton
          onClick={(e) => {
            e.stopPropagation();
            goPrev();
          }}
          sx={{
            position: 'absolute',
            left: 16,
            color: '#fff',
            bgcolor: 'rgba(255,255,255,0.1)',
            '&:hover': { bgcolor: 'rgba(255,255,255,0.2)' },
          }}
        >
          <ChevronLeftIcon style={{ width: 40, height: 40 }} />
        </IconButton>
      )}

      {hasNext && (
        <IconButton
          onClick={(e) => {
            e.stopPropagation();
            goNext();
          }}
          sx={{
            position: 'absolute',
            right: 16,
            color: '#fff',
            bgcolor: 'rgba(255,255,255,0.1)',
            '&:hover': { bgcolor: 'rgba(255,255,255,0.2)' },
          }}
        >
          <ChevronRightIcon style={{ width: 40, height: 40 }} />
        </IconButton>
      )}

      <Stack
        onClick={(e) => e.stopPropagation()}
        direction={{ xs: 'column', md: 'row' }}
        spacing={2}
        sx={{
          width: '100%',
          height: '100%',
          maxWidth: { md: 1400 },
          maxHeight: { md: '90vh' },
          p: 2,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Box
          sx={{
            flex: 1,
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 0,
          }}
        >
          {isVideo ? (
            <Box
              component="video"
              src={getDownloadUrl(asset.id)}
              controls
              autoPlay
              sx={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
            />
          ) : (
            <Box
              component="img"
              src={getDownloadUrl(asset.id)}
              alt={asset.filename}
              sx={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
            />
          )}
        </Box>

        <Box
          sx={{
            width: { xs: '100%', md: 280 },
            color: '#fff',
            bgcolor: 'rgba(255,255,255,0.08)',
            borderRadius: 2,
            p: 2,
            flexShrink: 0,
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
            Uploaded {new Date(asset.createdAt).toLocaleString()}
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
      </Stack>
    </Box>
  );
}
