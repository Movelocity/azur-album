import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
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

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2;
const SWIPE_COMMIT_RATIO = 0.15;
const EDGE_EPS = 1.5;
const SPRING = { damping: 28, stiffness: 320, mass: 0.8 };

type Props = {
  assets: Asset[];
  index: number;
  onIndexChange: (next: number) => void;
};

function GalleryImage({ asset }: { asset: Asset }) {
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

  return (
    <View style={styles.pageFill}>
      {preferOriginal ? (
        <Image source={{ uri: thumbUri, headers }} style={styles.media} resizeMode="contain" />
      ) : null}
      <Image
        source={{ uri: imageUri, headers }}
        style={styles.media}
        resizeMode="contain"
        onLoad={() => setImageReady(true)}
        onError={() => {
          if (preferOriginal) {
            setUseOriginal(false);
            setImageReady(false);
          }
        }}
      />
      {preferOriginal && !imageReady ? (
        <View style={styles.overlay} pointerEvents="none">
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : null}
    </View>
  );
}

function GalleryVideo({ asset, active }: { asset: Asset; active: boolean }) {
  const headers = authHeaders();
  const thumbUri = thumbnailUrl(asset.id, '640');
  const player = useVideoPlayer(null, (p) => {
    p.loop = false;
  });
  const { status: playerStatus, error: playerError } = useEvent(player, 'statusChange', {
    status: player.status,
  });

  useEffect(() => {
    if (!active) {
      try {
        player.pause();
      } catch {
        // player may already be released
      }
      return;
    }
    let cancelled = false;
    const source = {
      uri: downloadUrl(asset.id),
      headers: authHeaders(),
      contentType: 'progressive' as const,
    };
    void (async () => {
      try {
        await player.replaceAsync(source);
        if (!cancelled) player.play();
      } catch {
        // statusChange surfaces errors
      }
    })();
    return () => {
      cancelled = true;
      try {
        player.pause();
      } catch {
        // ignore
      }
    };
  }, [active, asset.id, player]);

  const videoFailed = playerStatus === 'error' || Boolean(playerError);
  const videoLoading = !videoFailed && playerStatus !== 'readyToPlay';

  return (
    <View style={styles.pageFill}>
      <Image source={{ uri: thumbUri, headers }} style={styles.media} resizeMode="contain" />
      {active && !videoFailed ? (
        <VideoView style={styles.media} player={player} nativeControls contentFit="contain" />
      ) : null}
      {active && videoLoading ? (
        <View style={styles.overlay} pointerEvents="none">
          <ActivityIndicator color={colors.accent} size="large" />
        </View>
      ) : null}
      {active && videoFailed ? (
        <View style={styles.overlay}>
          <Text style={styles.overlayTitle}>无法播放此视频</Text>
          <Text style={styles.overlayBody}>
            {playerError?.message ?? '设备可能不支持该编码格式（如部分 HEVC/MOV）'}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function GalleryPage({ asset, active }: { asset: Asset; active: boolean }) {
  if (isVideoAsset(asset)) {
    return <GalleryVideo asset={asset} active={active} />;
  }
  return <GalleryImage asset={asset} />;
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
}: SlotProps) {
  const animStyle = useAnimatedStyle(() => {
    const baseX = (itemIndex - indexSV.value) * widthSV.value + pagerX.value;
    const isActive = itemIndex === indexSV.value;
    return {
      width: widthSV.value,
      height: heightSV.value,
      transform: [
        { translateX: baseX + (isActive ? panX.value : 0) },
        { translateY: isActive ? panY.value : 0 },
        { scale: isActive ? scale.value : 1 },
      ],
    };
  });

  return (
    <Animated.View style={[styles.pageSlot, animStyle]}>
      <GalleryPage asset={asset} active={active} />
    </Animated.View>
  );
}

/**
 * Full-bleed media gallery: pinch/double-tap zoom, edge-gated page swipe (30% commit).
 * While zoomed, reaching an edge does not start paging; a following gesture that
 * begins already edge-stuck can enter the page-switch state.
 */
export function MediaGallery({ assets, index, onIndexChange }: Props) {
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
  const edgeReadyNext = useSharedValue(0);
  const edgeReadyPrev = useSharedValue(0);
  const pagerActive = useSharedValue(0);
  const animatingPage = useSharedValue(0);
  const zoomableSV = useSharedValue(1);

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
    widthSV.value = viewport.width;
    heightSV.value = viewport.height;
  }, [viewport, widthSV, heightSV]);

  useEffect(() => {
    const current = assets[index];
    zoomableSV.value = current && !isVideoAsset(current) ? 1 : 0;
  }, [assets, index, zoomableSV]);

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
    .onEnd((e, success) => {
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

      const fx = e.x - widthSV.value / 2;
      const fy = e.y - heightSV.value / 2;
      const next = DOUBLE_TAP_SCALE;
      const maxX = (widthSV.value * (next - 1)) / 2;
      const maxY = (heightSV.value * (next - 1)) / 2;
      const tx = clamp(-fx * (next - 1), -maxX, maxX);
      const ty = clamp(-fy * (next - 1), -maxY, maxY);
      scale.value = withTiming(next);
      panX.value = withTiming(tx);
      panY.value = withTiming(ty);
      savedScale.value = next;
      savedPanX.value = tx;
      savedPanY.value = ty;
      edgeReadyNext.value = 0;
      edgeReadyPrev.value = 0;
    });

  const composed = Gesture.Simultaneous(pinch, pan, doubleTap);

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
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  overlayTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 8,
    textAlign: 'center',
  },
  overlayBody: {
    color: colors.muted,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
});
