import { useCallback, useState } from 'react';
import { FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { authHeaders, listAlbums, thumbnailUrl } from '@/api/client';
import type { Album } from '@/api/types';
import { useSession } from '@/session/SessionContext';
import { Muted, Screen, Title } from '@/ui/primitives';
import { colors } from '@/theme';

export default function AlbumsScreen() {
  const { user, serverGate } = useSession();
  const router = useRouter();
  const [albums, setAlbums] = useState<Album[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const tree = await listAlbums();
      setAlbums(tree);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (serverGate === 'needs_setup' || serverGate === 'unreachable') {
    return <Redirect href="/server-setup" />;
  }
  if (!user) {
    return <Redirect href="/login" />;
  }

  return (
    <Screen style={{ paddingTop: 8 }}>
      <Title>相册</Title>
      <Muted>浏览顶层相册与作品集。上传请切到「上传」页或从其他 App 分享进来。</Muted>
      {error ? <Muted>{error}</Muted> : null}
      <FlatList
        data={albums}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load()} />}
        renderItem={({ item }) => (
          <Pressable style={styles.card} onPress={() => router.push(`/(main)/albums/${item.id}`)}>
            {item.coverAssetId ? (
              <Image
                source={{ uri: thumbnailUrl(item.coverAssetId), headers: authHeaders() }}
                style={styles.cover}
              />
            ) : (
              <View style={[styles.cover, styles.placeholder]}>
                <Text style={styles.placeholderText}>{item.name.slice(0, 1)}</Text>
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{item.name}</Text>
              <Text style={styles.meta}>
                {`${item.children?.length ?? 0} 个作品集 · ${item.assetCount ?? 0} 项`}
              </Text>
            </View>
          </Pressable>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cover: {
    width: 64,
    height: 64,
    borderRadius: 8,
    backgroundColor: colors.surfaceAlt,
  },
  placeholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderText: {
    color: colors.text,
    fontSize: 22,
    fontWeight: '700',
  },
  name: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  meta: {
    color: colors.muted,
    marginTop: 4,
  },
});
