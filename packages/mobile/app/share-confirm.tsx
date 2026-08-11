import { useEffect, useMemo, useState } from 'react';
import {
  Dimensions,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useShareIntentContext } from 'expo-share-intent';
import { listAlbums } from '@/api/client';
import type { Album } from '@/api/types';
import { clearPendingShare, loadPendingShare, savePendingShare } from '@/share/pending';
import { useSession } from '@/session/SessionContext';
import { useUploadQueue } from '@/upload/UploadContext';
import {
  flattenAlbumTargets,
  formatBytes,
  guessMimeType,
  isLikelyMedia,
} from '@/upload/mediaUtils';
import { copyManyToSandbox } from '@/upload/sandbox';
import type { LocalMediaFile } from '@/upload/queueLogic';
import { IconClose } from '@/ui/icons';
import { IconButton, Muted, PrimaryButton, Screen, SecondaryButton, Title } from '@/ui/primitives';
import { colors } from '@/theme';

const GAP = 8;
const COLS = 3;
const CELL = (Dimensions.get('window').width - 32 - GAP * (COLS - 1)) / COLS;

export default function ShareConfirmScreen() {
  const router = useRouter();
  const { user, targetAlbumPath, setTargetAlbumPath } = useSession();
  const { enqueue } = useUploadQueue();
  const { shareIntent, resetShareIntent, hasShareIntent, error: shareError } =
    useShareIntentContext();
  const [files, setFiles] = useState<LocalMediaFile[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [skipped, setSkipped] = useState(0);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [selected, setSelected] = useState<string | null>(targetAlbumPath);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const rawIncoming = (shareIntent.files ?? []).map((file) => ({
        uri: file.path,
        filename: file.fileName,
        mimeType: file.mimeType,
        size: file.size,
      }));

      let nextFiles: LocalMediaFile[] = [];
      let nextErrors: string[] = [];
      let nextSkipped = 0;

      if (rawIncoming.length > 0) {
        const media = rawIncoming.filter((file) =>
          isLikelyMedia({
            mimeType: file.mimeType,
            filename: file.filename,
            uri: file.uri,
          }),
        );
        nextSkipped = rawIncoming.length - media.length;
        const normalized = media.map((file) => ({
          ...file,
          mimeType: guessMimeType({
            mimeType: file.mimeType,
            filename: file.filename,
          }),
        }));
        const copied = await copyManyToSandbox(normalized);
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
      setSkipped(nextSkipped);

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

  const targets = useMemo(() => flattenAlbumTargets(albums), [albums]);
  const totalBytes = useMemo(
    () => files.reduce((sum, file) => sum + (file.size || 0), 0),
    [files],
  );

  const removeFile = (uri: string) => {
    setFiles((prev) => {
      const next = prev.filter((file) => file.uri !== uri);
      void savePendingShare({
        files: next,
        errors,
        createdAt: Date.now(),
      });
      return next;
    });
  };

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
        <Muted>从其他 App 选中一张或多张图片后，分享到 Azur Album 即可在此确认。</Muted>
        {shareError ? <Text style={styles.error}>{shareError}</Text> : null}
        <SecondaryButton label="返回" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen style={{ paddingBottom: 0 }}>
      <Title>确认上传</Title>
      <Muted>
        {loading
          ? '正在准备分享文件…'
          : `已选 ${files.length} 个媒体 · ${formatBytes(totalBytes)}。确认后才会入队上传。`}
      </Muted>
      {skipped > 0 ? (
        <Text style={styles.warn}>{`已跳过 ${skipped} 个非图片/视频文件`}</Text>
      ) : null}
      {shareError ? <Text style={styles.error}>{shareError}</Text> : null}

      <FlatList
        data={files}
        keyExtractor={(item) => item.uri}
        numColumns={COLS}
        columnWrapperStyle={{ gap: GAP }}
        style={{ flexGrow: 0, maxHeight: CELL * 2 + GAP + 8 }}
        ListHeaderComponent={
          <Text style={styles.section}>{loading ? '准备中…' : `媒体预览（${files.length}）`}</Text>
        }
        renderItem={({ item }) => {
          const isImage = item.mimeType.startsWith('image/');
          return (
            <View style={styles.cell}>
              {isImage ? (
                <Image source={{ uri: item.uri }} style={styles.preview} />
              ) : (
                <View style={[styles.preview, styles.previewFallback]}>
                  <Text style={styles.previewBadge}>视频</Text>
                  <Text style={styles.previewName} numberOfLines={2}>
                    {item.filename}
                  </Text>
                </View>
              )}
              <View style={styles.removeBtn}>
                <IconButton accessibilityLabel={`移除 ${item.filename}`} onPress={() => removeFile(item.uri)}>
                  <IconClose size={12} color={colors.text} />
                </IconButton>
              </View>
              <Text style={styles.sizeLabel}>{formatBytes(item.size)}</Text>
            </View>
          );
        }}
        ListEmptyComponent={!loading ? <Muted>没有可读的图片或视频。</Muted> : null}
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
        style={{ flexGrow: 0, maxHeight: 180 }}
        renderItem={({ item }) => {
          const active = selected === item.path;
          return (
            <Pressable
              onPress={() => setSelected(item.path)}
              style={[styles.target, active && styles.targetActive]}
            >
              <Text style={styles.targetText}>{item.label}</Text>
              <Text style={styles.path}>{item.path}</Text>
            </Pressable>
          );
        }}
        ListEmptyComponent={<Muted>暂无相册可选</Muted>}
      />

      <View style={styles.footer}>
        <PrimaryButton
          label={
            submitting
              ? '正在入队…'
              : `确认上传 ${files.length} 个`
          }
          onPress={() => void onConfirm()}
          loading={submitting}
          disabled={!selected || files.length === 0 || loading}
        />
        <View style={{ height: 10 }} />
        <SecondaryButton label="取消" onPress={onCancel} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: {
    color: colors.text,
    fontWeight: '700',
    marginTop: 4,
    marginBottom: 8,
  },
  warn: {
    color: colors.accent,
    marginBottom: 8,
    fontSize: 13,
  },
  error: {
    color: colors.danger,
    marginBottom: 4,
    fontSize: 13,
  },
  cell: {
    width: CELL,
    marginBottom: GAP,
  },
  preview: {
    width: CELL,
    height: CELL,
    borderRadius: 10,
    backgroundColor: colors.surfaceAlt,
  },
  previewFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  previewBadge: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 4,
  },
  previewName: {
    color: colors.text,
    fontSize: 11,
    textAlign: 'center',
  },
  removeBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
  },
  sizeLabel: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 4,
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
    backgroundColor: colors.surfaceAlt,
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
  footer: {
    marginTop: 12,
    paddingBottom: 16,
  },
});
