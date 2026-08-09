import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useShareIntentContext } from 'expo-share-intent';
import { listAlbums } from '@/api/client';
import type { Album } from '@/api/types';
import { clearPendingShare, loadPendingShare, savePendingShare } from '@/share/pending';
import { useSession } from '@/session/SessionContext';
import { useUploadQueue } from '@/upload/UploadContext';
import { copyManyToSandbox } from '@/upload/sandbox';
import type { LocalMediaFile } from '@/upload/queueLogic';
import { Muted, PrimaryButton, Screen, SecondaryButton, Title } from '@/ui/primitives';
import { colors } from '@/theme';

function flattenTargets(albums: Album[]): Array<{ path: string; label: string }> {
  const result: Array<{ path: string; label: string }> = [];
  for (const album of albums) {
    result.push({ path: album.relativePath, label: album.name });
    for (const child of album.children ?? []) {
      result.push({
        path: child.relativePath,
        label: `${album.name} / ${child.name}`,
      });
    }
  }
  return result;
}

export default function ShareConfirmScreen() {
  const router = useRouter();
  const { user, targetAlbumPath, setTargetAlbumPath } = useSession();
  const { enqueue } = useUploadQueue();
  const { shareIntent, resetShareIntent, hasShareIntent } = useShareIntentContext();
  const [files, setFiles] = useState<LocalMediaFile[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [selected, setSelected] = useState<string | null>(targetAlbumPath);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const incoming = (shareIntent.files ?? []).map((file) => ({
        uri: file.path,
        filename: file.fileName,
        mimeType: file.mimeType,
        size: file.size,
      }));

      let nextFiles: LocalMediaFile[] = [];
      let nextErrors: string[] = [];
      if (incoming.length > 0) {
        const copied = await copyManyToSandbox(incoming);
        nextFiles = copied.files;
        nextErrors = copied.errors;
        await savePendingShare({
          files: nextFiles,
          errors: nextErrors,
          createdAt: Date.now(),
        });
      } else {
        const pending = await loadPendingShare();
        if (pending) {
          nextFiles = pending.files;
          nextErrors = pending.errors;
        }
      }

      if (cancelled) return;
      setFiles(nextFiles);
      setErrors(nextErrors);

      if (!user) {
        setLoading(false);
        router.replace('/login');
        return;
      }

      try {
        const tree = await listAlbums();
        if (!cancelled) setAlbums(tree);
      } catch {
        // ignore; user can still see files
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [shareIntent, user, router]);

  const targets = useMemo(() => flattenTargets(albums), [albums]);

  const onConfirm = async () => {
    if (!selected || files.length === 0) return;
    setSubmitting(true);
    await setTargetAlbumPath(selected);
    enqueue(files, selected);
    await clearPendingShare();
    resetShareIntent();
    setSubmitting(false);
    router.replace('/(main)/upload');
  };

  const onCancel = () => {
    void clearPendingShare();
    resetShareIntent();
    router.back();
  };

  if (!hasShareIntent && files.length === 0 && !loading) {
    return (
      <Screen>
        <Title>没有待确认的分享</Title>
        <SecondaryButton label="返回" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Title>批量确认上传</Title>
      <Muted>确认后才会加入上传队列并开始传输。取消不会上传。</Muted>
      {loading ? <Muted>正在准备文件…</Muted> : null}
      <Text style={styles.section}>{`可读文件 ${files.length} 个`}</Text>
      <FlatList
        data={files}
        keyExtractor={(item) => item.uri}
        style={{ maxHeight: 160 }}
        renderItem={({ item }) => (
          <Text style={styles.file}>{`${item.filename} (${Math.round(item.size / 1024)} KB)`}</Text>
        )}
      />
      {errors.length > 0 ? (
        <View style={{ marginVertical: 8 }}>
          {errors.map((err) => (
            <Text key={err} style={styles.error}>
              {err}
            </Text>
          ))}
        </View>
      ) : null}
      <Text style={styles.section}>目标相册</Text>
      <FlatList
        data={targets}
        keyExtractor={(item) => item.path}
        style={{ flexGrow: 0, maxHeight: 220 }}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => setSelected(item.path)}
            style={[styles.target, selected === item.path && styles.targetActive]}
          >
            <Text style={styles.targetText}>{item.label}</Text>
            <Text style={styles.path}>{item.path}</Text>
          </Pressable>
        )}
      />
      <PrimaryButton
        label="确认并开始上传"
        onPress={() => void onConfirm()}
        loading={submitting}
        disabled={!selected || files.length === 0}
      />
      <SecondaryButton label="取消" onPress={onCancel} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: {
    color: colors.text,
    fontWeight: '700',
    marginTop: 8,
    marginBottom: 6,
  },
  file: {
    color: colors.muted,
    marginBottom: 4,
  },
  error: {
    color: colors.danger,
    marginBottom: 4,
  },
  target: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    padding: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  targetActive: {
    borderColor: colors.accent,
  },
  targetText: {
    color: colors.text,
    fontWeight: '600',
  },
  path: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 2,
  },
});
