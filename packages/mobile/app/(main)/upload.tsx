import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Redirect } from 'expo-router';
import { listAlbums } from '@/api/client';
import type { Album } from '@/api/types';
import { useSession } from '@/session/SessionContext';
import { useUploadQueue } from '@/upload/UploadContext';
import { copyManyToSandbox } from '@/upload/sandbox';
import { Muted, PrimaryButton, Screen, SecondaryButton, Title } from '@/ui/primitives';
import { colors } from '@/theme';

function flattenTargets(albums: Album[]): Array<{ path: string; label: string }> {
  const result: Array<{ path: string; label: string }> = [];
  for (const album of albums) {
    result.push({ path: album.relativePath, label: album.name });
    for (const child of album.children ?? []) {
      result.push({ path: child.relativePath, label: `${album.name} / ${child.name}` });
    }
  }
  return result;
}

export default function UploadScreen() {
  const { user, serverGate, targetAlbumPath, setTargetAlbumPath } = useSession();
  const {
    items,
    globalPaused,
    enqueue,
    pauseItem,
    resumeItem,
    retry,
    cancel,
    pauseAll,
    resumeAll,
    clearFinished,
  } = useUploadQueue();
  const [albums, setAlbums] = useState<Album[]>([]);
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    void listAlbums()
      .then(setAlbums)
      .catch(() => setAlbums([]));
  }, []);

  const targets = useMemo(() => flattenTargets(albums), [albums]);
  const activeCount = items.filter((i) => i.status === 'uploading' || i.status === 'pending').length;
  const successCount = items.filter((i) => i.status === 'success').length;

  if (serverGate === 'needs_setup' || serverGate === 'unreachable') {
    return <Redirect href="/server-setup" />;
  }
  if (!user) {
    return <Redirect href="/login" />;
  }

  const pickMedia = async () => {
    if (!targetAlbumPath) return;
    setPicking(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsMultipleSelection: true,
        quality: 1,
      });
      if (result.canceled) return;
      const copied = await copyManyToSandbox(
        result.assets.map((asset) => ({
          uri: asset.uri,
          filename: asset.fileName ?? asset.uri.split('/').pop() ?? `media-${Date.now()}`,
          mimeType: asset.mimeType,
          size: asset.fileSize,
        })),
      );
      enqueue(copied.files, targetAlbumPath);
    } finally {
      setPicking(false);
    }
  };

  return (
    <Screen style={{ paddingTop: 8 }}>
      <Title>上传队列</Title>
      <Muted>{`完成 ${successCount}/${items.length} · 进行中 ${activeCount}${globalPaused ? ' · 已全局暂停' : ''}`}</Muted>

      <Text style={styles.section}>目标相册</Text>
      <FlatList
        horizontal
        data={targets}
        keyExtractor={(item) => item.path}
        style={{ maxHeight: 52, marginBottom: 10 }}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => void setTargetAlbumPath(item.path)}
            style={[styles.chip, targetAlbumPath === item.path && styles.chipActive]}
          >
            <Text style={styles.chipText}>{item.label}</Text>
          </Pressable>
        )}
      />

      <PrimaryButton
        label="从相册选择并入队"
        onPress={() => void pickMedia()}
        loading={picking}
        disabled={!targetAlbumPath}
      />
      <View style={styles.row}>
        {globalPaused ? (
          <SecondaryButton label="全部继续" onPress={resumeAll} />
        ) : (
          <SecondaryButton label="全部暂停" onPress={pauseAll} />
        )}
        <SecondaryButton label="清除已完成" onPress={clearFinished} />
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        style={{ marginTop: 12 }}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Text style={styles.name}>{item.filename}</Text>
            <Text style={styles.meta}>
              {`${item.status} · ${Math.round(item.progress)}% · ${item.targetAlbumPath}`}
            </Text>
            {item.error ? <Text style={styles.error}>{item.error}</Text> : null}
            <View style={styles.row}>
              {item.status === 'uploading' ? (
                <SecondaryButton label="暂停" onPress={() => pauseItem(item.id)} />
              ) : null}
              {item.status === 'paused' ? (
                <SecondaryButton label="继续" onPress={() => resumeItem(item.id)} />
              ) : null}
              {item.status === 'error' ? (
                <SecondaryButton label="重试" onPress={() => retry(item.id)} />
              ) : null}
              {item.status !== 'success' ? (
                <SecondaryButton label="取消" onPress={() => cancel(item.id)} />
              ) : null}
            </View>
          </View>
        )}
        ListEmptyComponent={<Muted>队列为空。可从系统分享或上方选择媒体。</Muted>}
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
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 8,
  },
  chipActive: {
    borderColor: colors.accent,
    backgroundColor: colors.surfaceAlt,
  },
  chipText: {
    color: colors.text,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  name: {
    color: colors.text,
    fontWeight: '700',
  },
  meta: {
    color: colors.muted,
    marginTop: 4,
  },
  error: {
    color: colors.danger,
    marginTop: 4,
  },
});
