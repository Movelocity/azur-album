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
import * as ImagePicker from 'expo-image-picker';
import { Redirect } from 'expo-router';
import { listAlbums } from '@/api/client';
import type { Album } from '@/api/types';
import { useSession } from '@/session/SessionContext';
import { useUploadQueue } from '@/upload/UploadContext';
import {
  flattenAlbumTargets,
  formatBytes,
  guessMimeType,
  isLikelyMedia,
  uploadStatusLabel,
} from '@/upload/mediaUtils';
import { copyManyToSandbox } from '@/upload/sandbox';
import type { PersistedUploadItem } from '@/upload/queueLogic';
import { IconCheck, IconClose, IconPause, IconPlay, IconRetry, IconUpload } from '@/ui/icons';
import { IconButton, Muted, PrimaryButton, Screen, SecondaryButton, Title } from '@/ui/primitives';
import { colors } from '@/theme';

const THUMB = 56;

function statusColor(status: PersistedUploadItem['status']): string {
  switch (status) {
    case 'success':
      return colors.success;
    case 'error':
      return colors.danger;
    case 'uploading':
      return colors.accent;
    case 'paused':
      return colors.muted;
    default:
      return colors.muted;
  }
}

function QueueItemRow({
  item,
  onPause,
  onResume,
  onRetry,
  onCancel,
}: {
  item: PersistedUploadItem;
  onPause: () => void;
  onResume: () => void;
  onRetry: () => void;
  onCancel: () => void;
}) {
  const isImage = item.mimeType.startsWith('image/');
  const progress = Math.max(0, Math.min(100, item.progress));

  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <View style={styles.thumbWrap}>
          {isImage ? (
            <Image source={{ uri: item.localUri }} style={styles.thumb} />
          ) : (
            <View style={[styles.thumb, styles.thumbFallback]}>
              <Text style={styles.thumbBadge}>视频</Text>
            </View>
          )}
        </View>
        <View style={styles.cardBody}>
          <Text style={styles.name} numberOfLines={1}>
            {item.filename}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {`${uploadStatusLabel(item.status)} · ${formatBytes(item.bytesUploaded)} / ${formatBytes(item.bytesTotal)}`}
          </Text>
          <Text style={styles.path} numberOfLines={1}>
            {item.targetAlbumPath}
          </Text>
        </View>
        <View style={styles.actions}>
          {item.status === 'uploading' ? (
            <IconButton accessibilityLabel="暂停" onPress={onPause}>
              <IconPause size={16} color={colors.text} />
            </IconButton>
          ) : null}
          {item.status === 'paused' ? (
            <IconButton accessibilityLabel="继续" onPress={onResume}>
              <IconPlay size={16} color={colors.text} />
            </IconButton>
          ) : null}
          {item.status === 'error' ? (
            <IconButton accessibilityLabel="重试" onPress={onRetry}>
              <IconRetry size={16} color={colors.accent} />
            </IconButton>
          ) : null}
          {item.status === 'success' ? (
            <View style={styles.doneBadge}>
              <IconCheck size={16} color={colors.success} />
            </View>
          ) : (
            <IconButton accessibilityLabel="取消" onPress={onCancel}>
              <IconClose size={14} color={colors.muted} />
            </IconButton>
          )}
        </View>
      </View>

      <View style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            { width: `${progress}%`, backgroundColor: statusColor(item.status) },
          ]}
        />
      </View>
      {item.error ? <Text style={styles.error}>{item.error}</Text> : null}
    </View>
  );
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

  const targets = useMemo(() => flattenAlbumTargets(albums), [albums]);
  const activeCount = items.filter((i) => i.status === 'uploading' || i.status === 'pending').length;
  const successCount = items.filter((i) => i.status === 'success').length;
  const errorCount = items.filter((i) => i.status === 'error').length;
  const overallProgress =
    items.length === 0
      ? 0
      : items.reduce((sum, item) => sum + item.progress, 0) / items.length;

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
        selectionLimit: 0,
        quality: 1,
        orderedSelection: true,
      });
      if (result.canceled) return;
      const media = result.assets
        .filter((asset) =>
          isLikelyMedia({
            mimeType: asset.mimeType,
            filename: asset.fileName,
            uri: asset.uri,
          }),
        )
        .map((asset) => ({
          uri: asset.uri,
          filename: asset.fileName ?? asset.uri.split('/').pop() ?? `media-${Date.now()}`,
          mimeType: guessMimeType({
            mimeType: asset.mimeType,
            filename: asset.fileName,
          }),
          size: asset.fileSize,
        }));
      if (media.length === 0) return;
      const copied = await copyManyToSandbox(media);
      enqueue(copied.files, targetAlbumPath);
    } finally {
      setPicking(false);
    }
  };

  return (
    <Screen style={{ paddingTop: 8, paddingBottom: 0 }}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Title>上传</Title>
          <Muted>
            {items.length === 0
              ? '从系统相册多选，或从其他 App 分享多张图片到这里。'
              : `完成 ${successCount}/${items.length} · 进行中 ${activeCount}${errorCount ? ` · 失败 ${errorCount}` : ''}${globalPaused ? ' · 已全局暂停' : ''}`}
          </Muted>
        </View>
        <View style={styles.headerIcon}>
          <IconUpload size={22} color={colors.accent} />
        </View>
      </View>

      {items.length > 0 ? (
        <View style={styles.overallTrack}>
          <View style={[styles.overallFill, { width: `${Math.round(overallProgress)}%` }]} />
        </View>
      ) : null}

      <Text style={styles.section}>目标相册</Text>
      {targets.length === 0 ? (
        <Muted>暂无相册，请先在服务端创建。</Muted>
      ) : (
        <FlatList
          horizontal
          data={targets}
          keyExtractor={(item) => item.path}
          showsHorizontalScrollIndicator={false}
          style={{ maxHeight: 48, marginBottom: 12, flexGrow: 0 }}
          renderItem={({ item }) => {
            const active = targetAlbumPath === item.path;
            return (
              <Pressable
                onPress={() => void setTargetAlbumPath(item.path)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{item.label}</Text>
              </Pressable>
            );
          }}
        />
      )}

      <PrimaryButton
        label={picking ? '正在加入队列…' : '从相册多选并入队'}
        onPress={() => void pickMedia()}
        loading={picking}
        disabled={!targetAlbumPath || picking}
      />

      <View style={styles.toolbar}>
        {globalPaused ? (
          <SecondaryButton compact label="全部继续" onPress={resumeAll} />
        ) : (
          <SecondaryButton compact label="全部暂停" onPress={pauseAll} disabled={activeCount === 0} />
        )}
        <SecondaryButton
          compact
          label="清除已完成"
          onPress={clearFinished}
          disabled={successCount === 0}
        />
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        style={{ marginTop: 8, flex: 1 }}
        contentContainerStyle={items.length === 0 ? styles.emptyContainer : { paddingBottom: 24 }}
        renderItem={({ item }) => (
          <QueueItemRow
            item={item}
            onPause={() => pauseItem(item.id)}
            onResume={() => resumeItem(item.id)}
            onRetry={() => retry(item.id)}
            onCancel={() => cancel(item.id)}
          />
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>队列为空</Text>
            <Text style={styles.emptyBody}>
              可点上方按钮多选媒体，或在系统相册 / 文件管理器中选中多张图片后分享到 Azur Album。
            </Text>
          </View>
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  headerIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  overallTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.surface,
    marginBottom: 14,
    overflow: 'hidden',
  },
  overallFill: {
    height: '100%',
    backgroundColor: colors.accent,
  },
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
    color: colors.muted,
    fontWeight: '600',
  },
  chipTextActive: {
    color: colors.text,
  },
  toolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
    marginBottom: 4,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  thumbWrap: {
    width: THUMB,
    height: THUMB,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: colors.surfaceAlt,
  },
  thumb: {
    width: THUMB,
    height: THUMB,
  },
  thumbFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbBadge: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '700',
  },
  cardBody: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    color: colors.text,
    fontWeight: '700',
    fontSize: 14,
  },
  meta: {
    color: colors.muted,
    marginTop: 2,
    fontSize: 12,
  },
  path: {
    color: colors.muted,
    marginTop: 2,
    fontSize: 11,
    opacity: 0.85,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  doneBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    marginTop: 10,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
  error: {
    color: colors.danger,
    marginTop: 8,
    fontSize: 12,
  },
  emptyContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingBottom: 48,
  },
  empty: {
    alignItems: 'center',
    paddingHorizontal: Math.min(24, Dimensions.get('window').width * 0.08),
  },
  emptyTitle: {
    color: colors.text,
    fontWeight: '700',
    fontSize: 16,
    marginBottom: 8,
  },
  emptyBody: {
    color: colors.muted,
    textAlign: 'center',
    lineHeight: 20,
    fontSize: 13,
  },
});
