import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Image,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  clamp,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { authHeaders, downloadUrl, thumbnailUrl } from '@/api/client';
import type { Asset } from '@/api/types';
import { canPreviewOriginalImage, isVideoAsset } from '@/upload/mediaUtils';
import { colors } from '@/theme';
import { VideoCenterPlayButton } from '@/ui/VideoControls';

const MIN_SCALE = 1;
const MAX_SCALE = 8;
/** Used only when asset width/height is unknown. */
const FALLBACK_DOUBLE_TAP_SCALE = 2.5;
const SWIPE_COMMIT_RATIO = 0.15;
const EDGE_EPS = 1.5;
const SPRING = { damping: 28, stiffness: 320, mass: 0.8 };

/**
 * Double-tap target scale: toggle from contain's short-side fit to the other side.
 * Portrait viewport: width-fitted content (e.g. landscape shot) → fill height.
 * Landscape viewport: height-fitted content → fill width (judgment reversed).
 */
function fitOppositeScale(viewW: number, viewH: number, mediaW: number, mediaH: number): number {
  'worklet';
  if (viewW <= 0 || viewH <= 0 || mediaW <= 0 || mediaH <= 0) return FALLBACK_DOUBLE_TAP_SCALE;
  const viewAspect = viewW / viewH;
  const mediaAspect = mediaW / mediaH;
  const portraitViewport = viewH >= viewW;
  let next: number;
  if (portraitViewport) {
    if (mediaAspect > viewAspect) {
      // Contained by width → zoom until height fills.
      next = (viewH * mediaAspect) / viewW;
    } else {
      // Contained by height → zoom until width fills.
      next = viewW / (viewH * mediaAspect);
    }
  } else if (mediaAspect < viewAspect) {
    // Landscape viewport: height-fitted → fill width.
    next = viewW / (viewH * mediaAspect);
  } else {
    // Landscape viewport: width-fitted → fill height.
    next = (viewH * mediaAspect) / viewW;
  }
  if (next !== next || next === Infinity || next < 1) return 1;
  return clamp(next, 1, MAX_SCALE);
}

/** Server stores pixels on metadata; top-level width/height are optional/legacy. */
function getAssetPixelSize(asset: Asset | null | undefined): { width: number; height: number } {
  if (!asset) return { width: 0, height: 0 };
  const meta = asset.metadata ?? {};
  const w = Number(asset.width ?? meta.width ?? 0);
  const h = Number(asset.height ?? meta.height ?? 0);
  if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
    return { width: w, height: h };
  }
  return { width: 0, height: 0 };
}

export type VideoPlayback = 'idle' | 'playing' | 'paused';

export type VideoTimeInfo = {
  currentTime: number;
  duration: number;
};

type Props = {
  assets: Asset[];
  index: number;
  onIndexChange: (next: number) => void;
  /** Single tap (after double-tap fails) — typically toggle chrome. */
  onSingleTap?: () => void;
  /** Parent-owned play intent; idle means do not fetch/stream. */
  videoPlayback?: VideoPlayback;
  onVideoPlaybackChange?: (next: VideoPlayback) => void;
  onVideoTimeUpdate?: (info: VideoTimeInfo) => void;
  /** Parent assigns seek(seconds) while the active video player is mounted. */
  videoSeekRef?: MutableRefObject<((seconds: number) => void) | null>;
};

function GalleryImage({
  asset,
  onMeasuredSize,
}: {
  asset: Asset;
  onMeasuredSize?: (size: { width: number; height: number }) => void;
}) {
  const [useOriginal, setUseOriginal] = useState(true);
  const [imageReady, setImageReady] = useState(false);
  const headers = authHeaders();
  const thumbUri = thumbnailUrl(asset.id, '640');
  const preferOriginal = canPreviewOriginalImage(asset) && useOriginal;
  const imageUri = preferOriginal ? downloadUrl(asset.id) : thumbUri;

  useEffect(() => {
    setUseOriginal(true);
    setImageReady(false);
  }, [asset.id]);

  const reportSize = (width?: number, height?: number) => {
    if (!onMeasuredSize) return;
    if (!width || !height || width <= 0 || height <= 0) return;
    // Only fill in when metadata is missing — avoid overriding oriented server size.
    const known = getAssetPixelSize(asset);
    if (known.width > 0 && known.height > 0) return;
    onMeasuredSize({ width, height });
  };

  return (
    <View style={styles.pageFill}>
      {preferOriginal ? (
        <Image source={{ uri: thumbUri, headers }} style={styles.media} resizeMode="contain" />
      ) : null}
      <Image
        source={{ uri: imageUri, headers }}
        style={styles.media}
        resizeMode="contain"
        onLoad={(e) => {
          setImageReady(true);
          const src = e.nativeEvent.source;
          reportSize(src?.width, src?.height);
        }}
        onError={() => {
          if (preferOriginal) {
            setUseOriginal(false);
            setImageReady(false);
          }
        }}
      />
      {preferOriginal && !imageReady ? (
        <View style={styles.spinnerWrap} pointerEvents="none">
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : null}
    </View>
  );
}

function GalleryVideo({
  asset,
  active,
  playback,
  onPlaybackChange,
  onTimeUpdate,
  seekRef,
  onMeasuredSize,
}: {
  asset: Asset;
  active: boolean;
  playback: VideoPlayback;
  onPlaybackChange?: (next: VideoPlayback) => void;
  onTimeUpdate?: (info: VideoTimeInfo) => void;
  seekRef?: MutableRefObject<((seconds: number) => void) | null>;
  onMeasuredSize?: (size: { width: number; height: number }) => void;
}) {
  const headers = authHeaders();
  const thumbUri = thumbnailUrl(asset.id, '640');
  const [sourceReady, setSourceReady] = useState(false);
  const player = useVideoPlayer(null, (p) => {
    p.loop = false;
    p.timeUpdateEventInterval = 0.25;
  });
  const { status: playerStatus, error: playerError } = useEvent(player, 'statusChange', {
    status: player.status,
  });

  useEffect(() => {
    const known = getAssetPixelSize(asset);
    if (known.width > 0 && known.height > 0) {
      onMeasuredSize?.(known);
    }
  }, [asset, onMeasuredSize]);

  // Load stream only after the user hits play; play/pause toggles do not re-fetch.
  useEffect(() => {
    if (!active) {
      try {
        player.pause();
      } catch {
        // player may already be released
      }
      setSourceReady(false);
      return;
    }

    if (playback === 'idle') {
      try {
        player.pause();
      } catch {
        // ignore
      }
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        if (!sourceReady) {
          await player.replaceAsync({
            uri: downloadUrl(asset.id),
            headers: authHeaders(),
            contentType: 'progressive',
          });
          if (cancelled) return;
          setSourceReady(true);
        }
        if (cancelled) return;
        if (playback === 'playing') player.play();
        else player.pause();
      } catch {
        // statusChange surfaces errors
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [active, asset.id, playback, player, sourceReady]);

  // Natural end → paused so the control bar shows play again.
  useEffect(() => {
    if (!onPlaybackChange) return;
    const sub = player.addListener('playToEnd', () => {
      onPlaybackChange('paused');
    });
    return () => {
      sub.remove();
    };
  }, [onPlaybackChange, player]);

  useEffect(() => {
    if (!active || !onTimeUpdate) return;
    const sub = player.addListener('timeUpdate', ({ currentTime }) => {
      onTimeUpdate({ currentTime, duration: player.duration || 0 });
    });
    const sourceSub = player.addListener('sourceLoad', ({ duration }) => {
      onTimeUpdate({ currentTime: player.currentTime || 0, duration: duration || 0 });
    });
    return () => {
      sub.remove();
      sourceSub.remove();
    };
  }, [active, onTimeUpdate, player]);

  useEffect(() => {
    if (!seekRef) return;
    if (!active || playback === 'idle') {
      seekRef.current = null;
      return;
    }
    seekRef.current = (seconds: number) => {
      try {
        const dur = player.duration || 0;
        player.currentTime = Math.max(0, dur > 0 ? Math.min(seconds, dur) : seconds);
        onTimeUpdate?.({ currentTime: player.currentTime, duration: dur });
      } catch {
        // ignore
      }
    };
    return () => {
      seekRef.current = null;
    };
  }, [active, onTimeUpdate, playback, player, seekRef]);

  const videoFailed = playerStatus === 'error' || Boolean(playerError);
  const videoLoading =
    playback !== 'idle' && !videoFailed && playerStatus !== 'readyToPlay' && active;
  const showVideo = active && playback !== 'idle' && !videoFailed;

  return (
    <View style={styles.pageFill}>
      <Image
        source={{ uri: thumbUri, headers }}
        style={styles.media}
        resizeMode="contain"
        onLoad={(e) => {
          const known = getAssetPixelSize(asset);
          if (known.width > 0 && known.height > 0) return;
          const src = e.nativeEvent.source;
          if (src?.width && src?.height) onMeasuredSize?.({ width: src.width, height: src.height });
        }}
      />
      {showVideo ? (
        <VideoView style={styles.media} player={player} nativeControls={false} contentFit="contain" />
      ) : null}
      {videoLoading ? (
        <View style={styles.spinnerWrap} pointerEvents="none">
          <ActivityIndicator color={colors.accent} size="large" />
        </View>
      ) : null}
      {active && videoFailed ? (
        <View style={styles.errorWrap}>
          <Text style={styles.overlayTitle}>无法播放此视频</Text>
          <Text style={styles.overlayBody}>
            {playerError?.message ?? '设备可能不支持该编码格式（如部分 HEVC/MOV）'}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function GalleryPage({
  asset,
  active,
  videoPlayback,
  onVideoPlaybackChange,
  onVideoTimeUpdate,
  videoSeekRef,
  onMeasuredSize,
}: {
  asset: Asset;
  active: boolean;
  videoPlayback: VideoPlayback;
  onVideoPlaybackChange?: (next: VideoPlayback) => void;
  onVideoTimeUpdate?: (info: VideoTimeInfo) => void;
  videoSeekRef?: MutableRefObject<((seconds: number) => void) | null>;
  onMeasuredSize?: (size: { width: number; height: number }) => void;
}) {
  if (isVideoAsset(asset)) {
    return (
      <GalleryVideo
        asset={asset}
        active={active}
        playback={active ? videoPlayback : 'idle'}
        onPlaybackChange={onVideoPlaybackChange}
        onTimeUpdate={active ? onVideoTimeUpdate : undefined}
        seekRef={active ? videoSeekRef : undefined}
        onMeasuredSize={active ? onMeasuredSize : undefined}
      />
    );
  }
  return <GalleryImage asset={asset} onMeasuredSize={active ? onMeasuredSize : undefined} />;
}

type SlotProps = {
  asset: Asset;
  itemIndex: number;
  active: boolean;
  indexSV: SharedValue<number>;
  pagerX: SharedValue<number>;
  widthSV: SharedValue<number>;
  heightSV: SharedValue<number>;
  scale: SharedValue<number>;
  panX: SharedValue<number>;
  panY: SharedValue<number>;
  videoPlayback: VideoPlayback;
  onVideoPlaybackChange?: (next: VideoPlayback) => void;
  onVideoTimeUpdate?: (info: VideoTimeInfo) => void;
  videoSeekRef?: MutableRefObject<((seconds: number) => void) | null>;
  ignoreChromeTapRef?: MutableRefObject<boolean>;
  onMeasuredSize?: (size: { width: number; height: number }) => void;
};

/**
 * Absolutely positioned page keyed by asset id. On commit, indexSV and pagerX
 * update together so translateX stays visually continuous — no strip remount flash.
 */
function GalleryPageSlot({
  asset,
  itemIndex,
  active,
  indexSV,
  pagerX,
  widthSV,
  heightSV,
  scale,
  panX,
  panY,
  videoPlayback,
  onVideoPlaybackChange,
  onVideoTimeUpdate,
  videoSeekRef,
  ignoreChromeTapRef,
  onMeasuredSize,
}: SlotProps) {
  // Pager translation only — keeps neighbor pages sliding without inheriting zoom.
  const pagerStyle = useAnimatedStyle(() => {
    const baseX = (itemIndex - indexSV.value) * widthSV.value + pagerX.value;
    return {
      width: widthSV.value,
      height: heightSV.value,
      transform: [{ translateX: baseX }],
    };
  });

  // Zoom/pan applied identically to media and the center play overlay.
  const zoomStyle = useAnimatedStyle(() => {
    const isActive = itemIndex === indexSV.value;
    return {
      flex: 1,
      transform: [
        { translateX: isActive ? panX.value : 0 },
        { translateY: isActive ? panY.value : 0 },
        { scale: isActive ? scale.value : 1 },
      ],
    };
  });

  const playOverlayStyle = useAnimatedStyle(() => {
    const isActive = itemIndex === indexSV.value;
    return {
      position: 'absolute',
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
      zIndex: 2,
      elevation: 2,
      transform: [
        { translateX: isActive ? panX.value : 0 },
        { translateY: isActive ? panY.value : 0 },
        { scale: isActive ? scale.value : 1 },
      ],
    };
  });

  const pagePlayback = active ? videoPlayback : 'idle';
  const showCenterPlay = isVideoAsset(asset) && pagePlayback === 'idle';

  const startPlay = () => {
    if (!active) return;
    onVideoPlaybackChange?.('playing');
  };

  const markChromeTapIgnored = () => {
    if (!active || !ignoreChromeTapRef) return;
    ignoreChromeTapRef.current = true;
  };

  return (
    <Animated.View style={[styles.pageSlot, pagerStyle]}>
      <Animated.View style={zoomStyle} renderToHardwareTextureAndroid>
        <GalleryPage
          asset={asset}
          active={active}
          videoPlayback={videoPlayback}
          onVideoPlaybackChange={onVideoPlaybackChange}
          onVideoTimeUpdate={onVideoTimeUpdate}
          videoSeekRef={videoSeekRef}
          onMeasuredSize={onMeasuredSize}
        />
      </Animated.View>
      {showCenterPlay ? (
        <Animated.View
          pointerEvents={active ? 'box-none' : 'none'}
          style={playOverlayStyle}
          renderToHardwareTextureAndroid
        >
          <VideoCenterPlayButton
            onPress={startPlay}
            onPressIn={markChromeTapIgnored}
            interactive={active}
          />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

/**
 * Full-bleed media gallery: pinch/double-tap zoom, edge-gated page swipe (30% commit).
 * While zoomed, reaching an edge does not start paging; a following gesture that
 * begins already edge-stuck can enter the page-switch state.
 */
export function MediaGallery({
  assets,
  index,
  onIndexChange,
  onSingleTap,
  videoPlayback = 'idle',
  onVideoPlaybackChange,
  onVideoTimeUpdate,
  videoSeekRef,
}: Props) {
  const [viewport, setViewport] = useState(() => {
    const { width, height } = Dimensions.get('window');
    return { width, height };
  });

  const pagerX = useSharedValue(0);
  const scale = useSharedValue(1);
  const panX = useSharedValue(0);
  const panY = useSharedValue(0);
  const savedScale = useSharedValue(1);
  const savedPanX = useSharedValue(0);
  const savedPanY = useSharedValue(0);
  const pinchFocalX = useSharedValue(0);
  const pinchFocalY = useSharedValue(0);
  const widthSV = useSharedValue(viewport.width);
  const heightSV = useSharedValue(viewport.height);
  const indexSV = useSharedValue(index);
  const countSV = useSharedValue(assets.length);
  const mediaWidthSV = useSharedValue(0);
  const mediaHeightSV = useSharedValue(0);
  const edgeReadyNext = useSharedValue(0);
  const edgeReadyPrev = useSharedValue(0);
  const pagerActive = useSharedValue(0);
  const animatingPage = useSharedValue(0);
  const zoomableSV = useSharedValue(1);
  const ignoreChromeTapRef = useRef(false);

  const resetZoomValues = () => {
    'worklet';
    scale.value = 1;
    panX.value = 0;
    panY.value = 0;
    savedScale.value = 1;
    savedPanX.value = 0;
    savedPanY.value = 0;
    edgeReadyNext.value = 0;
    edgeReadyPrev.value = 0;
    pagerActive.value = 0;
  };

  // Sync from React only when parent index diverges (initial load / external nav).
  // Swipe commits already snap indexSV+pagerX atomically on the UI thread.
  useLayoutEffect(() => {
    if (indexSV.value === index) return;
    indexSV.value = index;
    pagerX.value = 0;
    scale.value = 1;
    panX.value = 0;
    panY.value = 0;
    savedScale.value = 1;
    savedPanX.value = 0;
    savedPanY.value = 0;
    edgeReadyNext.value = 0;
    edgeReadyPrev.value = 0;
    pagerActive.value = 0;
    animatingPage.value = 0;
  }, [index]);

  useEffect(() => {
    countSV.value = assets.length;
  }, [assets.length, countSV]);

  useEffect(() => {
    const size = getAssetPixelSize(assets[index]);
    mediaWidthSV.value = size.width;
    mediaHeightSV.value = size.height;
  }, [assets, index, mediaHeightSV, mediaWidthSV]);

  const onMeasuredSize = useCallback(
    (size: { width: number; height: number }) => {
      if (size.width <= 0 || size.height <= 0) return;
      mediaWidthSV.value = size.width;
      mediaHeightSV.value = size.height;
    },
    [mediaHeightSV, mediaWidthSV],
  );

  useEffect(() => {
    widthSV.value = viewport.width;
    heightSV.value = viewport.height;
  }, [viewport, widthSV, heightSV]);

  useEffect(() => {
    // Images and videos both support pinch / double-tap zoom.
    zoomableSV.value = 1;
  }, [zoomableSV]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setViewport({ width, height });
    }
  };

  const notifyIndexChange = useCallback(
    (next: number) => {
      onIndexChange(next);
    },
    [onIndexChange],
  );

  const notifySingleTap = useCallback(() => {
    if (ignoreChromeTapRef.current) {
      ignoreChromeTapRef.current = false;
      return;
    }
    onSingleTap?.();
  }, [onSingleTap]);

  const pinch = Gesture.Pinch()
    .onBegin((e) => {
      if (animatingPage.value || zoomableSV.value === 0) return;
      savedScale.value = scale.value;
      savedPanX.value = panX.value;
      savedPanY.value = panY.value;
      pinchFocalX.value = e.focalX - widthSV.value / 2;
      pinchFocalY.value = e.focalY - heightSV.value / 2;
      pagerActive.value = 0;
    })
    .onUpdate((e) => {
      if (animatingPage.value || zoomableSV.value === 0) return;
      const next = clamp(savedScale.value * e.scale, MIN_SCALE, MAX_SCALE);
      const ratio = next / (savedScale.value || 1);
      const maxX = (widthSV.value * (next - 1)) / 2;
      const maxY = (heightSV.value * (next - 1)) / 2;
      const fx = pinchFocalX.value;
      const fy = pinchFocalY.value;
      scale.value = next;
      if (next <= 1.05) {
        panX.value = 0;
        panY.value = 0;
      } else {
        panX.value = clamp(fx - (fx - savedPanX.value) * ratio, -maxX, maxX);
        panY.value = clamp(fy - (fy - savedPanY.value) * ratio, -maxY, maxY);
      }
    })
    .onEnd(() => {
      if (scale.value <= 1.05) {
        scale.value = withTiming(1);
        panX.value = withTiming(0);
        panY.value = withTiming(0);
        savedScale.value = 1;
        savedPanX.value = 0;
        savedPanY.value = 0;
        edgeReadyNext.value = 0;
        edgeReadyPrev.value = 0;
      } else {
        savedScale.value = scale.value;
        savedPanX.value = panX.value;
        savedPanY.value = panY.value;
        const maxX = (widthSV.value * (scale.value - 1)) / 2;
        edgeReadyNext.value = panX.value <= -maxX + EDGE_EPS ? 1 : 0;
        edgeReadyPrev.value = panX.value >= maxX - EDGE_EPS ? 1 : 0;
      }
    });

  const pan = Gesture.Pan()
    .maxPointers(1)
    .minDistance(6)
    .onBegin(() => {
      if (animatingPage.value) return;
      savedPanX.value = panX.value;
      savedPanY.value = panY.value;
      pagerActive.value = scale.value <= 1.05 ? 1 : 0;
    })
    .onUpdate((e) => {
      if (animatingPage.value) return;
      const w = widthSV.value;
      const h = heightSV.value;
      const canPrev = indexSV.value > 0;
      const canNext = indexSV.value < countSV.value - 1;

      if (scale.value <= 1.05) {
        pagerActive.value = 1;
        let x = e.translationX;
        if ((!canPrev && x > 0) || (!canNext && x < 0)) x *= 0.35;
        pagerX.value = x;
        return;
      }

      if (pagerActive.value) {
        let x = e.translationX;
        if ((!canPrev && x > 0) || (!canNext && x < 0)) x *= 0.35;
        pagerX.value = x;
        return;
      }

      const maxX = (w * (scale.value - 1)) / 2;
      const maxY = (h * (scale.value - 1)) / 2;
      const startedAtRight = edgeReadyNext.value === 1;
      const startedAtLeft = edgeReadyPrev.value === 1;

      if (startedAtRight && e.translationX < 0 && canNext) {
        pagerActive.value = 1;
        resetZoomValues();
        pagerX.value = e.translationX;
        return;
      }
      if (startedAtLeft && e.translationX > 0 && canPrev) {
        pagerActive.value = 1;
        resetZoomValues();
        pagerX.value = e.translationX;
        return;
      }

      panX.value = clamp(savedPanX.value + e.translationX, -maxX, maxX);
      panY.value = clamp(savedPanY.value + e.translationY, -maxY, maxY);
    })
    .onEnd(() => {
      if (animatingPage.value) return;

      if (pagerActive.value) {
        const w = widthSV.value;
        const threshold = w * SWIPE_COMMIT_RATIO;
        const canPrev = indexSV.value > 0;
        const canNext = indexSV.value < countSV.value - 1;

        if (pagerX.value <= -threshold && canNext) {
          animatingPage.value = 1;
          pagerX.value = withTiming(-w, { duration: 220 }, (finished) => {
            if (!finished) return;
            // Atomic UI-thread snap: page at index+1 stays at x=0 before/after.
            const next = indexSV.value + 1;
            indexSV.value = next;
            pagerX.value = 0;
            resetZoomValues();
            animatingPage.value = 0;
            runOnJS(notifyIndexChange)(next);
          });
          return;
        }
        if (pagerX.value >= threshold && canPrev) {
          animatingPage.value = 1;
          pagerX.value = withTiming(w, { duration: 220 }, (finished) => {
            if (!finished) return;
            const next = indexSV.value - 1;
            indexSV.value = next;
            pagerX.value = 0;
            resetZoomValues();
            animatingPage.value = 0;
            runOnJS(notifyIndexChange)(next);
          });
          return;
        }

        pagerX.value = withSpring(0, SPRING);
        pagerActive.value = 0;
        return;
      }

      if (scale.value <= 1.05) {
        resetZoomValues();
        return;
      }

      const maxX = (widthSV.value * (scale.value - 1)) / 2;
      const maxY = (heightSV.value * (scale.value - 1)) / 2;
      panX.value = clamp(panX.value, -maxX, maxX);
      panY.value = clamp(panY.value, -maxY, maxY);
      savedPanX.value = panX.value;
      savedPanY.value = panY.value;
      edgeReadyNext.value = panX.value <= -maxX + EDGE_EPS ? 1 : 0;
      edgeReadyPrev.value = panX.value >= maxX - EDGE_EPS ? 1 : 0;
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .maxDuration(280)
    .onEnd((_e, success) => {
      if (!success || animatingPage.value || zoomableSV.value === 0) return;

      if (scale.value > 1.05) {
        scale.value = withTiming(1);
        panX.value = withTiming(0);
        panY.value = withTiming(0);
        savedScale.value = 1;
        savedPanX.value = 0;
        savedPanY.value = 0;
        edgeReadyNext.value = 0;
        edgeReadyPrev.value = 0;
        return;
      }

      const next = fitOppositeScale(
        widthSV.value,
        heightSV.value,
        mediaWidthSV.value,
        mediaHeightSV.value,
      );
      if (next <= 1.05) return;

      // Keep content centered. Focal zoom on letterbox taps pushes the media off-screen.
      scale.value = withTiming(next);
      panX.value = withTiming(0);
      panY.value = withTiming(0);
      savedScale.value = next;
      savedPanX.value = 0;
      savedPanY.value = 0;
      edgeReadyNext.value = 0;
      edgeReadyPrev.value = 0;
    });

  const singleTap = Gesture.Tap()
    .numberOfTaps(1)
    .maxDuration(250)
    .onEnd((_e, success) => {
      if (!success || animatingPage.value) return;
      runOnJS(notifySingleTap)();
    });

  // Prefer double-tap zoom; fall through to chrome toggle on single tap.
  const taps = Gesture.Exclusive(doubleTap, singleTap);
  const composed = Gesture.Simultaneous(pinch, pan, taps);

  const windowIndexes = useMemo(() => {
    const out: number[] = [];
    for (let i = index - 1; i <= index + 1; i += 1) {
      if (i >= 0 && i < assets.length) out.push(i);
    }
    return out;
  }, [assets.length, index]);

  if (!assets[index] || viewport.width <= 0) {
    return <View style={styles.root} onLayout={onLayout} />;
  }

  return (
    <View style={styles.root} onLayout={onLayout}>
      <GestureDetector gesture={composed}>
        <Animated.View style={[styles.viewport, { width: viewport.width, height: viewport.height }]}>
          {windowIndexes.map((itemIndex) => {
            const asset = assets[itemIndex];
            if (!asset) return null;
            return (
              <GalleryPageSlot
                key={asset.id}
                asset={asset}
                itemIndex={itemIndex}
                active={itemIndex === index}
                indexSV={indexSV}
                pagerX={pagerX}
                widthSV={widthSV}
                heightSV={heightSV}
                scale={scale}
                panX={panX}
                panY={panY}
                videoPlayback={videoPlayback}
                onVideoPlaybackChange={onVideoPlaybackChange}
                onVideoTimeUpdate={onVideoTimeUpdate}
                videoSeekRef={videoSeekRef}
                ignoreChromeTapRef={ignoreChromeTapRef}
                onMeasuredSize={onMeasuredSize}
              />
            );
          })}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000',
    overflow: 'hidden',
  },
  viewport: {
    overflow: 'hidden',
  },
  pageSlot: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  pageFill: {
    flex: 1,
    backgroundColor: '#000',
  },
  media: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'transparent',
  },
  spinnerWrap: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorWrap: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  overlayTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 8,
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  overlayBody: {
    color: colors.muted,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    textShadowColor: 'rgba(0,0,0,0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
});
