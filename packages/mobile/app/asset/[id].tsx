import { useEffect, useLayoutEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useNavigation } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useVideoPlayer, VideoView } from 'expo-video';
import { authHeaders, downloadUrl, getAsset, thumbnailUrl } from '@/api/client';
import type { Asset } from '@/api/types';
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

  useEffect(() => {
    if (!id) return;
    void getAsset(id)
      .then(setAsset)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : '加载失败'));
  }, [id]);

  const isVideo = asset?.type === 'video';
  // Hooks must stay above any early return — otherwise loading→ready changes hook count and crashes.
  const player = useVideoPlayer(
    isVideo && asset ? { uri: downloadUrl(asset.id), headers: authHeaders() } : null,
    (p) => {
      p.pause();
    }
  );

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

  // Prefer server WebP thumbnail: Android often cannot decode HEIC, and
  // some uploads keep a lying .png extension over HEIF bytes.
  const imageUri = thumbnailUrl(asset.id, '640');
  const headers = authHeaders();
  const bottomPad = Math.max(insets.bottom, 12);

  return (
    <View style={styles.root}>
      <View style={styles.stage}>
        {isVideo ? (
          <VideoView
            style={styles.media}
            player={player}
            nativeControls
            contentFit="contain"
          />
        ) : (
          <Image source={{ uri: imageUri, headers }} style={styles.media} resizeMode="contain" />
        )}
      </View>

      {showInfo ? (
        <View style={styles.infoPanel}>
          <Text style={styles.infoTitle} numberOfLines={2}>
            {asset.filename}
          </Text>
          <Text style={styles.infoMeta}>{isVideo ? '视频' : '图片'}</Text>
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
    flex: 1,
    width: '100%',
    backgroundColor: colors.bg,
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
