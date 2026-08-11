import { useCallback, useLayoutEffect, useState } from 'react';
import {
  Dimensions,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter, useFocusEffect } from 'expo-router';
import { authHeaders, getAlbum, listAlbumAssets, thumbnailUrl } from '@/api/client';
import type { Album, Asset } from '@/api/types';
import { isVideoAsset } from '@/upload/mediaUtils';
import { Muted, Screen } from '@/ui/primitives';
import { colors } from '@/theme';

/** Tight gutters between cells; not zero — reads like a classic album grid. */
const GAP = 2;
const COLS = 3;
const SIZE = (Dimensions.get('window').width - 32 - GAP * (COLS - 1)) / COLS;

export default function AlbumDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const navigation = useNavigation();
  const router = useRouter();
  const [album, setAlbum] = useState<Album | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setRefreshing(true);
    setError(null);
    try {
      const [albumData, assetData] = await Promise.all([
        getAlbum(id),
        listAlbumAssets(id, { page: 1, limit: 200 }),
      ]);
      setAlbum(albumData);
      setAssets(assetData.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      setRefreshing(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // Put the album name in the nav header so it doesn't look like a transient tip.
  useLayoutEffect(() => {
    navigation.setOptions({ title: album?.name ?? '相册' });
  }, [navigation, album?.name]);

  const series = album?.children ?? [];

  return (
    <Screen style={{ paddingTop: 8 }}>
      {error ? <Muted>{error}</Muted> : null}
      <FlatList
        data={assets}
        keyExtractor={(item) => item.id}
        numColumns={COLS}
        columnWrapperStyle={{ gap: GAP }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load()} />}
        ListHeaderComponent={
          <View>
            {series.length > 0 ? (
              <View style={{ marginBottom: 12 }}>
                <Text style={styles.section}>作品集</Text>
                {series.map((child) => (
                  <Pressable
                    key={child.id}
                    style={styles.series}
                    onPress={() => router.push(`/(main)/albums/${child.id}`)}
                  >
                    <Text style={styles.seriesText}>{child.name}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <Text style={styles.section}>媒体</Text>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() =>
              router.push({ pathname: '/asset/[id]', params: { id: item.id, albumId: id } })
            }
            style={styles.cell}
          >
            <Image
              source={{ uri: thumbnailUrl(item.id), headers: authHeaders() }}
              style={styles.thumb}
            />
            {isVideoAsset(item) ? <Text style={styles.badge}>视频</Text> : null}
          </Pressable>
        )}
        ListEmptyComponent={!refreshing ? <Muted>暂无媒体</Muted> : null}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: {
    color: colors.text,
    fontWeight: '700',
    marginBottom: 8,
  },
  series: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  seriesText: {
    color: colors.text,
    fontWeight: '600',
  },
  cell: {
    width: SIZE,
    marginBottom: GAP,
  },
  thumb: {
    width: SIZE,
    height: SIZE,
    borderRadius: 0,
    backgroundColor: colors.surfaceAlt,
  },
  badge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    backgroundColor: 'rgba(0,0,0,0.55)',
    color: '#fff',
    fontSize: 10,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: 'hidden',
  },
});
