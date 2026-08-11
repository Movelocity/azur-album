import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getAsset, listAlbumAssets } from '@/api/client';
import type { Asset } from '@/api/types';
import { canPreviewOriginalImage, isVideoAsset } from '@/upload/mediaUtils';
import { IconInfo, IconOrientationLock, IconPause, IconPlay } from '@/ui/icons';
import { MediaGallery, type VideoPlayback, type VideoTimeInfo } from '@/ui/MediaGallery';
import { VideoBottomBar } from '@/ui/VideoControls';
import { Muted, Screen, Title } from '@/ui/primitives';
import { colors } from '@/theme';

const HEADER_BTN = 44;

export default function AssetScreen() {
  const { id, albumId: albumIdParam } = useLocalSearchParams<{
    id: string;
    albumId?: string;
  }>();
  const navigation = useNavigation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  const [assets, setAssets] = useState<Asset[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showInfo, setShowInfo] = useState(false);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [orientationLocked, setOrientationLocked] = useState(false);
  const [videoPlayback, setVideoPlayback] = useState<VideoPlayback>('idle');
  const [videoTime, setVideoTime] = useState<VideoTimeInfo>({ currentTime: 0, duration: 0 });
  const videoSeekRef = useRef<((seconds: number) => void) | null>(null);
  const [loading, setLoading] = useState(true);
  /** Immediate index for swipe; avoids waiting on router.setParams before re-render. */
  const [swipeIndex, setSwipeIndex] = useState<number | null>(null);
  const assetsRef = useRef(assets);
  assetsRef.current = assets;

  const routeIndex = useMemo(() => {
    if (!id || assets.length === 0) return 0;
    const i = assets.findIndex((a) => a.id === id);
    return i >= 0 ? i : 0;
  }, [assets, id]);

  const index = swipeIndex ?? routeIndex;
  const asset = assets[index] ?? null;
  const isVideo = asset ? isVideoAsset(asset) : false;

  useEffect(() => {
    // Drop swipe override once the route id has caught up.
    if (swipeIndex !== null && routeIndex === swipeIndex) {
      setSwipeIndex(null);
    }
  }, [routeIndex, swipeIndex]);

  useEffect(() => {
    if (!id) return;

    // Swipe / setParams: keep existing album list, avoid refetch flicker.
    if (assetsRef.current.some((a) => a.id === id)) {
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    void (async () => {
      try {
        const current = await getAsset(id);
        if (cancelled) return;

        const albumId = typeof albumIdParam === 'string' && albumIdParam ? albumIdParam : current.albumId;
        try {
          const list = await listAlbumAssets(albumId, { page: 1, limit: 500 });
          if (cancelled) return;
          const items = list.items;
          if (items.some((a) => a.id === current.id)) {
            setAssets(items);
          } else {
            setAssets([current, ...items.filter((a) => a.id !== current.id)]);
          }
        } catch {
          if (!cancelled) setAssets([current]);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '加载失败');
          setAssets([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [id, albumIdParam]);

  // Allow device rotation on this screen; restore portrait when leaving.
  useEffect(() => {
    void ScreenOrientation.unlockAsync();
    return () => {
      void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
    };
  }, []);

  useEffect(() => {
    if (orientationLocked) {
      void (async () => {
        const current = await ScreenOrientation.getOrientationAsync();
        const lock =
          current === ScreenOrientation.Orientation.LANDSCAPE_LEFT ||
          current === ScreenOrientation.Orientation.LANDSCAPE_RIGHT
            ? ScreenOrientation.OrientationLock.LANDSCAPE
            : ScreenOrientation.OrientationLock.PORTRAIT_UP;
        await ScreenOrientation.lockAsync(lock);
      })();
      return;
    }
    void ScreenOrientation.unlockAsync();
  }, [orientationLocked]);

  const resetVideoUi = useCallback(() => {
    setVideoPlayback('idle');
    setVideoTime({ currentTime: 0, duration: 0 });
  }, []);

  const onIndexChange = useCallback(
    (next: number) => {
      const nextAsset = assets[next];
      if (!nextAsset) return;
      setShowInfo(false);
      resetVideoUi();
      setChromeVisible(true);
      setSwipeIndex(next);
      router.setParams({
        id: nextAsset.id,
        ...(nextAsset.albumId ? { albumId: nextAsset.albumId } : {}),
      });
    },
    [assets, resetVideoUi, router],
  );

  const toggleChrome = useCallback(() => {
    setChromeVisible((v) => {
      const next = !v;
      if (!next) setShowInfo(false);
      return next;
    });
  }, []);

  const togglePlay = useCallback(() => {
    setVideoPlayback((prev) => {
      if (prev === 'idle' || prev === 'paused') return 'playing';
      return 'paused';
    });
  }, []);

  const onSeek = useCallback((seconds: number) => {
    videoSeekRef.current?.(seconds);
    setVideoTime((prev) => ({ ...prev, currentTime: seconds }));
  }, []);

  const onVideoTimeUpdate = useCallback((info: VideoTimeInfo) => {
    setVideoTime(info);
  }, []);

  const headerRight = useCallback(() => {
    if (!asset || !chromeVisible) return null;
    const playing = videoPlayback === 'playing';
    return (
      <View style={styles.headerRightRow}>
        {isVideo && isLandscape ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={playing ? '暂停' : '播放'}
            onPress={togglePlay}
            hitSlop={10}
            style={({ pressed }) => [styles.headerBtn, pressed && styles.headerBtnPressed]}
          >
            {playing ? <IconPause size={20} color="#fff" /> : <IconPlay size={20} color="#fff" />}
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={orientationLocked ? '解锁屏幕方向' : '锁定屏幕方向'}
          onPress={() => setOrientationLocked((v) => !v)}
          hitSlop={10}
          style={({ pressed }) => [
            styles.headerBtn,
            orientationLocked && styles.headerBtnActive,
            pressed && styles.headerBtnPressed,
          ]}
        >
          <IconOrientationLock size={20} color="#fff" locked={orientationLocked} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={showInfo ? '隐藏媒体信息' : '显示媒体信息'}
          onPress={() => setShowInfo((v) => !v)}
          hitSlop={10}
          style={({ pressed }) => [styles.headerBtn, pressed && styles.headerBtnPressed]}
        >
          <IconInfo size={20} color={showInfo ? colors.accent : '#fff'} />
        </Pressable>
      </View>
    );
  }, [
    asset,
    chromeVisible,
    isLandscape,
    isVideo,
    orientationLocked,
    showInfo,
    togglePlay,
    videoPlayback,
  ]);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: '',
      headerTransparent: true,
      headerStyle: { backgroundColor: 'transparent' },
      headerTintColor: '#fff',
      headerShadowVisible: false,
      headerBackButtonDisplayMode: 'minimal',
      headerShown: chromeVisible,
      headerRight,
    });
  }, [navigation, chromeVisible, headerRight]);

  if (error) {
    return (
      <Screen>
        <Title>媒体</Title>
        <Muted>{error}</Muted>
      </Screen>
    );
  }

  if (loading || !asset) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const infoMeta = isVideo
    ? '视频'
    : canPreviewOriginalImage(asset)
      ? '图片 · 原图'
      : '图片 · 预览图';

  const playing = videoPlayback === 'playing';
  const showBottomBar = chromeVisible && isVideo;
  const bottomBarHeight = isLandscape ? 56 : 110;

  return (
    <View style={styles.root}>
      <MediaGallery
        assets={assets}
        index={index}
        onIndexChange={onIndexChange}
        onSingleTap={toggleChrome}
        videoPlayback={isVideo ? videoPlayback : 'idle'}
        onVideoPlaybackChange={setVideoPlayback}
        onVideoTimeUpdate={onVideoTimeUpdate}
        videoSeekRef={videoSeekRef}
      />

      {chromeVisible ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.chrome,
            {
              paddingTop: insets.top,
              height: insets.top + HEADER_BTN,
              paddingRight: isVideo && isLandscape ? 148 : 108,
            },
          ]}
        >
          <Text style={styles.filename} numberOfLines={1}>
            {asset.filename}
          </Text>
        </View>
      ) : null}

      {showBottomBar ? (
        <VideoBottomBar
          currentTime={videoTime.currentTime}
          duration={videoTime.duration}
          onSeek={onSeek}
          showPlayRow={!isLandscape}
          playing={playing}
          onTogglePlay={togglePlay}
          bottomInset={insets.bottom}
        />
      ) : null}

      {chromeVisible && showInfo ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.infoWrap,
            {
              paddingBottom: showBottomBar
                ? Math.max(insets.bottom, 10) + bottomBarHeight
                : Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View style={styles.infoPanel}>
            <Text style={styles.infoTitle} numberOfLines={2}>
              {asset.filename}
            </Text>
            <Text style={styles.infoMeta}>
              {infoMeta}
              {asset.mimeType ? ` · ${asset.mimeType}` : null}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#000',
  },
  headerRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginRight: 4,
  },
  headerBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  headerBtnActive: {
    backgroundColor: 'rgba(91,155,213,0.45)',
  },
  headerBtnPressed: {
    opacity: 0.7,
  },
  chrome: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingLeft: 52,
    justifyContent: 'center',
  },
  filename: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'left',
    textShadowColor: 'rgba(0,0,0,0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  infoWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
  },
  infoPanel: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(11,28,44,0.88)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  infoTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 4,
  },
  infoMeta: {
    color: colors.muted,
    fontSize: 13,
  },
});
