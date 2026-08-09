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
const DOUBLE_TAP_SCALE = 2;
const TAP_MOVE_THRESHOLD = 10;
const TAP_TIME_THRESHOLD = 300;
const DOUBLE_TAP_DELAY = 280;
const DOUBLE_TAP_DISTANCE = 24;
const SWIPE_DISTANCE_THRESHOLD = 50;
const SWIPE_TIME_THRESHOLD = 500;
const WHEEL_ZOOM_FACTOR = 0.0015;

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
  const mousePanStartRef = useRef<{ x: number; y: number; translate: Translate } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const singleTapTimerRef = useRef<number | null>(null);
  const ignoreClickRef = useRef(false);

  const clearSingleTapTimer = useCallback(() => {
    if (singleTapTimerRef.current !== null) {
      window.clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = null;
    }
  }, []);

  const resetView = useCallback(() => {
    scaleRef.current = 1;
    translateRef.current = { x: 0, y: 0 };
    setScale(1);
    setTranslate({ x: 0, y: 0 });
  }, []);

  const applyScaleAtPoint = useCallback((nextScale: number, clientX: number, clientY: number) => {
    const clamped = Math.min(Math.max(nextScale, MIN_SCALE), MAX_SCALE);
    const container = mediaRef.current?.getBoundingClientRect();
    if (!container || clamped <= 1.05) {
      scaleRef.current = 1;
      translateRef.current = { x: 0, y: 0 };
      setScale(1);
      setTranslate({ x: 0, y: 0 });
      return;
    }

    const prevScale = scaleRef.current;
    const offsetX = clientX - container.left - container.width / 2;
    const offsetY = clientY - container.top - container.height / 2;
    const ratio = clamped / (prevScale || 1);
    const nextTranslate = clampTranslate(
      {
        x: offsetX - (offsetX - translateRef.current.x) * ratio,
        y: offsetY - (offsetY - translateRef.current.y) * ratio,
      },
      clamped,
      container
    );
    scaleRef.current = clamped;
    translateRef.current = nextTranslate;
    setScale(clamped);
    setTranslate(nextTranslate);
  }, []);

  const applyScale = useCallback((nextScale: number) => {
    const container = mediaRef.current?.getBoundingClientRect();
    if (!container) {
      const clamped = Math.min(Math.max(nextScale, MIN_SCALE), MAX_SCALE);
      if (clamped <= 1.05) {
        resetView();
        return;
      }
      scaleRef.current = clamped;
      setScale(clamped);
      return;
    }
    applyScaleAtPoint(
      nextScale,
      container.left + container.width / 2,
      container.top + container.height / 2
    );
  }, [applyScaleAtPoint, resetView]);

  const goPrev = useCallback(() => {
    if (hasPrev) {
      clearSingleTapTimer();
      lastTapRef.current = null;
      resetView();
      setUiVisible(true);
      onChangeIndex(currentIndex - 1);
    }
  }, [hasPrev, currentIndex, onChangeIndex, resetView, clearSingleTapTimer]);

  const goNext = useCallback(() => {
    if (hasNext) {
      clearSingleTapTimer();
      lastTapRef.current = null;
      resetView();
      setUiVisible(true);
      onChangeIndex(currentIndex + 1);
    }
  }, [hasNext, currentIndex, onChangeIndex, resetView, clearSingleTapTimer]);

  const handleDownload = useCallback(() => {
    if (!asset) return;
    void triggerDownload(asset.id, asset.filename);
  }, [asset]);

  const toggleUi = useCallback(() => {
    setUiVisible((prev) => !prev);
  }, []);

  const handleImageDoubleTap = useCallback(
    (clientX: number, clientY: number) => {
      if (!asset || asset.mimeType.startsWith('video/')) return;
      if (scaleRef.current > 1.05) {
        resetView();
      } else {
        applyScaleAtPoint(DOUBLE_TAP_SCALE, clientX, clientY);
      }
    },
    [asset, applyScaleAtPoint, resetView]
  );

  const handleTouchTap = useCallback(
    (clientX: number, clientY: number) => {
      const now = Date.now();
      const lastTap = lastTapRef.current;
      if (
        lastTap &&
        now - lastTap.time < DOUBLE_TAP_DELAY &&
        Math.abs(clientX - lastTap.x) < DOUBLE_TAP_DISTANCE &&
        Math.abs(clientY - lastTap.y) < DOUBLE_TAP_DISTANCE
      ) {
        clearSingleTapTimer();
        lastTapRef.current = null;
        handleImageDoubleTap(clientX, clientY);
        return;
      }

      lastTapRef.current = { time: now, x: clientX, y: clientY };
      clearSingleTapTimer();
      singleTapTimerRef.current = window.setTimeout(() => {
        singleTapTimerRef.current = null;
        toggleUi();
      }, DOUBLE_TAP_DELAY);
    },
    [clearSingleTapTimer, handleImageDoubleTap, toggleUi]
  );

  useEffect(() => {
    resetView();
    setUiVisible(true);
    clearSingleTapTimer();
    lastTapRef.current = null;
  }, [currentIndex, resetView, clearSingleTapTimer]);

  useEffect(() => {
    scaleRef.current = scale;
  }, [scale]);

  useEffect(() => {
    translateRef.current = translate;
  }, [translate]);

  useEffect(() => {
    return () => {
      clearSingleTapTimer();
    };
  }, [clearSingleTapTimer]);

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
    if (!node || !asset || asset.mimeType.startsWith('video/')) return;

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const factor = Math.exp(-event.deltaY * WHEEL_ZOOM_FACTOR);
      applyScaleAtPoint(scaleRef.current * factor, event.clientX, event.clientY);
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || event.button !== 0) return;
      if (scaleRef.current <= 1.05) return;
      mousePanStartRef.current = {
        x: event.clientX,
        y: event.clientY,
        translate: { ...translateRef.current },
      };
      node.setPointerCapture(event.pointerId);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || !mousePanStartRef.current) return;
      const dx = event.clientX - mousePanStartRef.current.x;
      const dy = event.clientY - mousePanStartRef.current.y;
      if (Math.abs(dx) <= TAP_MOVE_THRESHOLD && Math.abs(dy) <= TAP_MOVE_THRESHOLD) {
        return;
      }
      ignoreClickRef.current = true;
      setIsGesturing(true);
      event.preventDefault();
      const container = node.getBoundingClientRect();
      const nextTranslate = clampTranslate(
        {
          x: mousePanStartRef.current.translate.x + dx,
          y: mousePanStartRef.current.translate.y + dy,
        },
        scaleRef.current,
        container
      );
      translateRef.current = nextTranslate;
      setTranslate(nextTranslate);
    };

    const onPointerUp = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      if (mousePanStartRef.current) {
        mousePanStartRef.current = null;
        setIsGesturing(false);
      }
      if (node.hasPointerCapture(event.pointerId)) {
        node.releasePointerCapture(event.pointerId);
      }
      if (ignoreClickRef.current) {
        window.setTimeout(() => {
          ignoreClickRef.current = false;
        }, 0);
      }
    };

    node.addEventListener('wheel', onWheel, { passive: false });
    node.addEventListener('pointerdown', onPointerDown);
    node.addEventListener('pointermove', onPointerMove);
    node.addEventListener('pointerup', onPointerUp);
    node.addEventListener('pointercancel', onPointerUp);
    return () => {
      node.removeEventListener('wheel', onWheel);
      node.removeEventListener('pointerdown', onPointerDown);
      node.removeEventListener('pointermove', onPointerMove);
      node.removeEventListener('pointerup', onPointerUp);
      node.removeEventListener('pointercancel', onPointerUp);
    };
  }, [asset, applyScaleAtPoint]);

  useEffect(() => {
    const node = mediaRef.current;
    if (!node) return;

    const isImage = Boolean(asset && !asset.mimeType.startsWith('video/'));

    const getDistance = (touches: TouchList): number => {
      const dx = touches[0].clientX - touches[1].clientX;
      const dy = touches[0].clientY - touches[1].clientY;
      return Math.sqrt(dx * dx + dy * dy);
    };

    const markIgnoreClick = () => {
      ignoreClickRef.current = true;
      window.setTimeout(() => {
        ignoreClickRef.current = false;
      }, 400);
    };

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length === 1) {
        const touch = event.touches[0];
        touchStartRef.current = {
          x: touch.clientX,
          y: touch.clientY,
          time: Date.now(),
          moved: false,
        };
        if (isImage && scaleRef.current > 1.05) {
          panStartRef.current = {
            x: touch.clientX,
            y: touch.clientY,
            translate: { ...translateRef.current },
          };
        } else {
          panStartRef.current = null;
        }
      } else if (event.touches.length === 2 && isImage) {
        clearSingleTapTimer();
        lastTapRef.current = null;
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
        const touch = event.touches[0];
        const dx = touch.clientX - panStartRef.current.x;
        const dy = touch.clientY - panStartRef.current.y;
        if (Math.abs(dx) > TAP_MOVE_THRESHOLD || Math.abs(dy) > TAP_MOVE_THRESHOLD) {
          if (touchStartRef.current) {
            touchStartRef.current.moved = true;
          }
          event.preventDefault();
          setIsGesturing(true);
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
        }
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

      if (panStartRef.current && touchStartRef.current?.moved) {
        panStartRef.current = null;
        touchStartRef.current = null;
        setIsGesturing(false);
        return;
      }

      panStartRef.current = null;
      setIsGesturing(false);

      if (!touchStartRef.current) return;

      const start = touchStartRef.current;
      touchStartRef.current = null;
      markIgnoreClick();

      const endTouch = event.changedTouches[0];
      const diffX = endTouch.clientX - start.x;
      const diffY = endTouch.clientY - start.y;
      const elapsed = Date.now() - start.time;

      if (!start.moved && elapsed < TAP_TIME_THRESHOLD) {
        handleTouchTap(endTouch.clientX, endTouch.clientY);
        return;
      }

      if (
        scaleRef.current <= 1.05 &&
        Math.abs(diffX) > Math.abs(diffY) &&
        Math.abs(diffX) > SWIPE_DISTANCE_THRESHOLD &&
        elapsed < SWIPE_TIME_THRESHOLD
      ) {
        clearSingleTapTimer();
        lastTapRef.current = null;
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
  }, [applyScale, asset, clearSingleTapTimer, goNext, goPrev, handleTouchTap]);

  if (!asset) {
    return <></>;
  }

  const isVideo = asset.mimeType.startsWith('video/');
  const chromeTransition = 'opacity 0.2s ease';
  const imageTransform = `translate(${translate.x}px, ${translate.y}px) scale(${scale})`;

  const handleMediaClick = (event: React.MouseEvent) => {
    event.stopPropagation();
    if (ignoreClickRef.current) return;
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
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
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
                maxHeight: '100%',
                objectFit: 'contain',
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
                maxHeight: '100%',
                objectFit: 'contain',
                transform: imageTransform,
                transition: isGesturing ? 'none' : 'transform 0.2s ease',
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
