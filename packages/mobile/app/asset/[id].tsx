import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { authHeaders, downloadUrl, getAsset } from '@/api/client';
import type { Asset } from '@/api/types';
import { Muted, Screen, Title } from '@/ui/primitives';
import { colors } from '@/theme';

export default function AssetScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [asset, setAsset] = useState<Asset | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    void getAsset(id)
      .then(setAsset)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : '加载失败'));
  }, [id]);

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

  const uri = downloadUrl(asset.id);
  const headers = authHeaders();
  const player = useVideoPlayer(
    asset.type === 'video' ? { uri, headers } : null,
    (p) => {
      p.pause();
    }
  );

  return (
    <Screen style={{ paddingTop: 8 }}>
      <Title>{asset.filename}</Title>
      <Muted>{asset.type === 'video' ? '视频' : '图片'}</Muted>
      {asset.type === 'video' ? (
        <VideoView
          style={styles.media}
          player={player}
          nativeControls
          contentFit="contain"
        />
      ) : (
        <Image source={{ uri, headers }} style={styles.media} resizeMode="contain" />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
  },
  media: {
    flex: 1,
    width: '100%',
    backgroundColor: colors.surface,
    borderRadius: 12,
  },
});
