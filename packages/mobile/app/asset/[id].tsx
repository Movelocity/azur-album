import { useEffect, useLayoutEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useEvent } from 'expo';
import { useLocalSearchParams, useNavigation } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useVideoPlayer, VideoView } from 'expo-video';
import { authHeaders, downloadUrl, getAsset, thumbnailUrl } from '@/api/client';
import type { Asset } from '@/api/types';
import { canPreviewOriginalImage, isVideoAsset } from '@/upload/mediaUtils';
import { IconInfo } from '@/ui/icons';
import { Muted, Screen, Title } from '@/ui/primitives';
import { colors } from '@/theme';

export default function AssetScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const [asset, setAsset] = useState<Asset | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showInfo, setShowInfo] = useState(false);
  const [useOriginal, setUseOriginal] = useState(true);
  const [imageReady, setImageReady] = useState(false);

  useEffect(() => {
    if (!id) return;
    setAsset(null);
    setError(null);
    setUseOriginal(true);
    setImageReady(false);
    void getAsset(id)
      .then(setAsset)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : '加载失败'));
  }, [id]);

  const isVideo = asset ? isVideoAsset(asset) : false;
  // Hooks must stay above any early return — otherwise loading→ready changes hook count and crashes.
  const player = useVideoPlayer(null, (p) => {
    p.loop = false;
  });
  const { status: playerStatus, error: playerError } = useEvent(player, 'statusChange', {
    status: player.status,
  });

  useEffect(() => {
    if (!asset || !isVideoAsset(asset)) return;
    let cancelled = false;
    const source = {
      uri: downloadUrl(asset.id),
      headers: authHeaders(),
      contentType: 'progressive' as const,
    };
    void (async () => {
      try {
        await player.replaceAsync(source);
        if (!cancelled) {
          player.play();
        }
      } catch {
        // statusChange will surface playerError when decode/network fails
      }
    })();
    return () => {
      cancelled = true;
      try {
        player.pause();
      } catch {
        // player may already be released
      }
    };
  }, [asset, player]);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: asset?.filename ?? '媒体',
      headerStyle: { backgroundColor: colors.bg },
      headerTintColor: colors.text,
      headerShadowVisible: false,
      headerTitleStyle: { fontSize: 16, fontWeight: '600' },
      headerBackButtonDisplayMode: 'minimal',
    });
  }, [navigation, asset?.filename]);

  if (error) {
    return (
      <Screen>
        <Title>媒体</Title>
        <Muted>{error}</Muted>
      </Screen>
    );
  }

  if (!asset) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const headers = authHeaders();
  const thumbUri = thumbnailUrl(asset.id, '640');
  // Prefer original download for Android-decodable formats; HEIC stays on server WebP thumb.
  const preferOriginal = !isVideo && canPreviewOriginalImage(asset) && useOriginal;
  const imageUri = preferOriginal ? downloadUrl(asset.id) : thumbUri;
  const bottomPad = Math.max(insets.bottom, 12);
  const videoFailed = isVideo && (playerStatus === 'error' || Boolean(playerError));
  const videoLoading = isVideo && !videoFailed && playerStatus !== 'readyToPlay';

  return (
    <View style={styles.root}>
      <View style={styles.stage}>
        {isVideo ? (
          <>
            {/* Poster while buffering / if playback fails */}
            <Image
              source={{ uri: thumbUri, headers }}
              style={styles.poster}
              resizeMode="contain"
            />
            {!videoFailed ? (
              <VideoView
                style={styles.media}
                player={player}
                nativeControls
                contentFit="contain"
              />
            ) : null}
            {videoLoading ? (
              <View style={styles.overlay} pointerEvents="none">
                <ActivityIndicator color={colors.accent} size="large" />
              </View>
            ) : null}
            {videoFailed ? (
              <View style={styles.overlay}>
                <Text style={styles.overlayTitle}>无法播放此视频</Text>
                <Text style={styles.overlayBody}>
                  {playerError?.message ?? '设备可能不支持该编码格式（如部分 HEVC/MOV）'}
                </Text>
              </View>
            ) : null}
          </>
        ) : (
          <>
            {/* Instant low-res base while original loads */}
            {preferOriginal ? (
              <Image
                source={{ uri: thumbUri, headers }}
                style={styles.poster}
                resizeMode="contain"
              />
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
          </>
        )}
      </View>

      {showInfo ? (
        <View style={styles.infoPanel}>
          <Text style={styles.infoTitle} numberOfLines={2}>
            {asset.filename}
          </Text>
          <Text style={styles.infoMeta}>
            {isVideo
              ? '视频'
              : useOriginal && canPreviewOriginalImage(asset)
                ? '图片 · 原图'
                : '图片 · 预览图'}
            {asset.mimeType ? ` · ${asset.mimeType}` : null}
          </Text>
        </View>
      ) : null}

      <View style={[styles.toolbar, { paddingBottom: bottomPad }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={showInfo ? '隐藏媒体信息' : '显示媒体信息'}
          onPress={() => setShowInfo((v) => !v)}
          style={({ pressed }) => [styles.toolBtn, pressed && styles.toolBtnPressed]}
        >
          <IconInfo size={22} color={showInfo ? colors.accent : colors.text} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
  },
  stage: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  media: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'transparent',
  },
  poster: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.bg,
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
  infoPanel: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 4,
    backgroundColor: colors.bg,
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
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 28,
    paddingTop: 10,
    backgroundColor: colors.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  toolBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  toolBtnPressed: {
    opacity: 0.7,
  },
});
