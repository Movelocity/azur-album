import { useEffect, useCallback, useRef, useState } from 'react';
import {
  Box,
  IconButton,
  Stack,
  Typography,
  useTheme,
} from '@mui/material';
import {
  Close as CloseIcon,
  ChevronLeft as ChevronLeftIcon,
  ChevronRight as ChevronRightIcon,
  Download as DownloadIcon,
  InfoOutlined as InfoIcon,
} from '@mui/icons-material';
import { getDownloadUrl, triggerDownload } from '@/services/api';
import type { Asset } from '@/pages/AlbumDetail';

interface MediaLightboxProps {
  assets: Asset[];
  currentIndex: number;
  onClose: () => void;
  onChangeIndex: (index: number) => void;
  onOpenInfo?: (asset: Asset) => void;
}

interface Translate {
  x: number;
  y: number;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const TAP_MOVE_THRESHOLD = 10;
const TAP_TIME_THRESHOLD = 300;
const SWIPE_DISTANCE_THRESHOLD = 50;
const SWIPE_TIME_THRESHOLD = 500;

function clampTranslate(translate: Translate, scale: number, container: DOMRect): Translate {
  if (scale <= 1) {
    return { x: 0, y: 0 };
  }
  const maxX = (container.width * (scale - 1)) / 2;
  const maxY = (container.height * (scale - 1)) / 2;
  return {
    x: Math.min(Math.max(translate.x, -maxX), maxX),
    y: Math.min(Math.max(translate.y, -maxY), maxY),
  };
}

export function MediaLightbox({
  assets,
  currentIndex,
  onClose,
  onChangeIndex,
  onOpenInfo,
}: MediaLightboxProps): React.JSX.Element {
  const theme = useTheme();
  const asset = assets[currentIndex];
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex < assets.length - 1;

  const [scale, setScale] = useState(1);
  const [translate, setTranslate] = useState<Translate>({ x: 0, y: 0 });
  const [uiVisible, setUiVisible] = useState(true);
  const [isGesturing, setIsGesturing] = useState(false);

  const mediaRef = useRef<HTMLDivElement>(null);
  const scaleRef = useRef(1);
  const translateRef = useRef<Translate>({ x: 0, y: 0 });
  const touchStartRef = useRef<{ x: number; y: number; time: number; moved: boolean } | null>(null);
  const pinchStartRef = useRef<{ distance: number; scale: number } | null>(null);
  const panStartRef = useRef<{ x: number; y: number; translate: Translate } | null>(null);

  const resetView = useCallback(() => {
    scaleRef.current = 1;
    translateRef.current = { x: 0, y: 0 };
    setScale(1);
    setTranslate({ x: 0, y: 0 });
  }, []);

  const applyScale = useCallback((nextScale: number) => {
    const clamped = Math.min(Math.max(nextScale, MIN_SCALE), MAX_SCALE);
    scaleRef.current = clamped;
    if (clamped <= 1.05) {
      scaleRef.current = 1;
      translateRef.current = { x: 0, y: 0 };
      setScale(1);
      setTranslate({ x: 0, y: 0 });
      return;
    }
    const container = mediaRef.current?.getBoundingClientRect();
    if (container) {
      const nextTranslate = clampTranslate(translateRef.current, clamped, container);
      translateRef.current = nextTranslate;
      setTranslate(nextTranslate);
    }
    setScale(clamped);
  }, []);

  const goPrev = useCallback(() => {
    if (hasPrev) {
      resetView();
      setUiVisible(true);
      onChangeIndex(currentIndex - 1);
    }
  }, [hasPrev, currentIndex, onChangeIndex, resetView]);

  const goNext = useCallback(() => {
    if (hasNext) {
      resetView();
      setUiVisible(true);
      onChangeIndex(currentIndex + 1);
    }
  }, [hasNext, currentIndex, onChangeIndex, resetView]);

  const handleDownload = useCallback(() => {
    if (!asset) return;
    void triggerDownload(asset.id, asset.filename);
  }, [asset]);

  const toggleUi = useCallback(() => {
    setUiVisible((prev) => !prev);
  }, []);

  useEffect(() => {
    resetView();
    setUiVisible(true);
  }, [currentIndex, resetView]);

  useEffect(() => {
    scaleRef.current = scale;
  }, [scale]);

  useEffect(() => {
    translateRef.current = translate;
  }, [translate]);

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

  useEffect(() => {
    const node = mediaRef.current;
    if (!node) return;

    const getDistance = (touches: TouchList): number => {
      const dx = touches[0].clientX - touches[1].clientX;
      const dy = touches[0].clientY - touches[1].clientY;
      return Math.sqrt(dx * dx + dy * dy);
    };

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length === 1) {
        const touch = event.touches[0];
        if (scaleRef.current > 1.05 && asset && !asset.mimeType.startsWith('video/')) {
          panStartRef.current = {
            x: touch.clientX,
            y: touch.clientY,
            translate: { ...translateRef.current },
          };
          setIsGesturing(true);
        } else {
          touchStartRef.current = {
            x: touch.clientX,
            y: touch.clientY,
            time: Date.now(),
            moved: false,
          };
        }
      } else if (event.touches.length === 2 && asset && !asset.mimeType.startsWith('video/')) {
        touchStartRef.current = null;
        panStartRef.current = null;
        pinchStartRef.current = {
          distance: getDistance(event.touches),
          scale: scaleRef.current,
        };
        setIsGesturing(true);
      }
    };

    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length === 2 && pinchStartRef.current) {
        event.preventDefault();
        const distance = getDistance(event.touches);
        const ratio = distance / pinchStartRef.current.distance;
        applyScale(pinchStartRef.current.scale * ratio);
        return;
      }

      if (event.touches.length === 1 && panStartRef.current) {
        event.preventDefault();
        const touch = event.touches[0];
        const dx = touch.clientX - panStartRef.current.x;
        const dy = touch.clientY - panStartRef.current.y;
        const container = node.getBoundingClientRect();
        const nextTranslate = clampTranslate(
          {
            x: panStartRef.current.translate.x + dx,
            y: panStartRef.current.translate.y + dy,
          },
          scaleRef.current,
          container
        );
        translateRef.current = nextTranslate;
        setTranslate(nextTranslate);
        return;
      }

      if (event.touches.length === 1 && touchStartRef.current) {
        const touch = event.touches[0];
        const dx = touch.clientX - touchStartRef.current.x;
        const dy = touch.clientY - touchStartRef.current.y;
        if (Math.abs(dx) > TAP_MOVE_THRESHOLD || Math.abs(dy) > TAP_MOVE_THRESHOLD) {
          touchStartRef.current.moved = true;
        }
      }
    };

    const onTouchEnd = (event: TouchEvent) => {
      if (pinchStartRef.current) {
        pinchStartRef.current = null;
        setIsGesturing(false);
        if (scaleRef.current <= 1.05) {
          applyScale(1);
        }
        return;
      }

      if (panStartRef.current) {
        panStartRef.current = null;
        setIsGesturing(false);
        return;
      }

      if (!touchStartRef.current) return;

      const start = touchStartRef.current;
      touchStartRef.current = null;

      if (scaleRef.current > 1.05) {
        return;
      }

      const endTouch = event.changedTouches[0];
      const diffX = endTouch.clientX - start.x;
      const diffY = endTouch.clientY - start.y;
      const elapsed = Date.now() - start.time;

      if (!start.moved && elapsed < TAP_TIME_THRESHOLD) {
        toggleUi();
        return;
      }

      if (
        !start.moved &&
        Math.abs(diffX) > Math.abs(diffY) &&
        Math.abs(diffX) > SWIPE_DISTANCE_THRESHOLD &&
        elapsed < SWIPE_TIME_THRESHOLD
      ) {
        if (diffX < 0) {
          goNext();
        } else {
          goPrev();
        }
      }
    };

    node.addEventListener('touchstart', onTouchStart, { passive: true });
    node.addEventListener('touchmove', onTouchMove, { passive: false });
    node.addEventListener('touchend', onTouchEnd, { passive: true });

    return () => {
      node.removeEventListener('touchstart', onTouchStart);
      node.removeEventListener('touchmove', onTouchMove);
      node.removeEventListener('touchend', onTouchEnd);
    };
  }, [applyScale, asset, goNext, goPrev, toggleUi]);

  if (!asset) {
    return <></>;
  }

  const isVideo = asset.mimeType.startsWith('video/');
  const chromeTransition = 'opacity 0.2s ease';
  const imageTransform = `translate(${translate.x}px, ${translate.y}px) scale(${scale})`;

  const handleMediaClick = (event: React.MouseEvent) => {
    event.stopPropagation();
    toggleUi();
  };

  return (
    <Box
      sx={{
        position: 'fixed',
        inset: 0,
        zIndex: theme.zIndex.modal + 10,
        bgcolor: 'rgba(0, 0, 0, 0.75)',
        display: 'flex',
        flexDirection: 'column',
      }}
      role="dialog"
      aria-modal="true"
      aria-label="media lightbox"
    >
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
          opacity: uiVisible ? 1 : 0,
          pointerEvents: uiVisible ? 'auto' : 'none',
          transition: chromeTransition,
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
          {onOpenInfo && (
            <IconButton
              aria-label="view details"
              onClick={(e) => {
                e.stopPropagation();
                onOpenInfo(asset);
              }}
              sx={{
                color: '#fff',
                bgcolor: 'rgba(255,255,255,0.12)',
                '&:hover': { bgcolor: 'rgba(255,255,255,0.25)' },
              }}
            >
              <InfoIcon />
            </IconButton>
          )}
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

      {hasPrev && (
        <IconButton
          aria-label="previous"
          onClick={(e) => {
            e.stopPropagation();
            goPrev();
          }}
          sx={{
            position: 'absolute',
            left: { xs: 8, md: 16 },
            top: '50%',
            transform: 'translateY(-50%)',
            zIndex: 2,
            color: '#fff',
            bgcolor: 'rgba(255,255,255,0.12)',
            '&:hover': { bgcolor: 'rgba(255,255,255,0.25)' },
            opacity: uiVisible ? 1 : 0,
            pointerEvents: uiVisible ? 'auto' : 'none',
            transition: chromeTransition,
          }}
        >
          <ChevronLeftIcon sx={{ fontSize: { xs: 32, md: 40 } }} />
        </IconButton>
      )}
      {hasNext && (
        <IconButton
          aria-label="next"
          onClick={(e) => {
            e.stopPropagation();
            goNext();
          }}
          sx={{
            position: 'absolute',
            right: { xs: 8, md: 16 },
            top: '50%',
            transform: 'translateY(-50%)',
            zIndex: 2,
            color: '#fff',
            bgcolor: 'rgba(255,255,255,0.12)',
            '&:hover': { bgcolor: 'rgba(255,255,255,0.25)' },
            opacity: uiVisible ? 1 : 0,
            pointerEvents: uiVisible ? 'auto' : 'none',
            transition: chromeTransition,
          }}
        >
          <ChevronRightIcon sx={{ fontSize: { xs: 32, md: 40 } }} />
        </IconButton>
      )}

      <Box
        onClick={handleMediaClick}
        sx={{
          flexGrow: 1,
          width: '100%',
          height: '100%',
          p: uiVisible ? { xs: 7, md: 2 } : { xs: 1, md: 2 },
          pt: uiVisible ? { xs: 8, md: 2 } : { xs: 1, md: 2 },
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          transition: 'padding 0.2s ease',
        }}
      >
        <Box
          ref={mediaRef}
          sx={{
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 0,
            touchAction: scale > 1 || isGesturing ? 'none' : 'manipulation',
          }}
        >
          {isVideo ? (
            <Box
              component="video"
              src={getDownloadUrl(asset.id)}
              controls
              preload="metadata"
              onClick={(e) => e.stopPropagation()}
              sx={{
                maxWidth: '100%',
                maxHeight: uiVisible ? '90vh' : '100vh',
                objectFit: 'contain',
                transition: 'max-height 0.2s ease',
              }}
            />
          ) : (
            <Box
              component="img"
              src={getDownloadUrl(asset.id)}
              alt={asset.filename}
              draggable={false}
              sx={{
                maxWidth: '100%',
                maxHeight: uiVisible ? '90vh' : '100vh',
                objectFit: 'contain',
                transform: imageTransform,
                transition: isGesturing ? 'none' : 'transform 0.2s ease, max-height 0.2s ease',
                cursor: scale > 1 ? 'grab' : 'default',
                userSelect: 'none',
                WebkitUserSelect: 'none',
              }}
            />
          )}
        </Box>
      </Box>
    </Box>
  );
}
