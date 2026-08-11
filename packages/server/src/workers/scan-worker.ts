import path from 'path';
import fs from 'fs/promises';
import fg from 'fast-glob';
import { eq, inArray } from 'drizzle-orm';
import { config } from '@/config.js';
import { db, users, assets, albums } from '@/db/index.js';
import {
  computeChecksum,
  resolveMediaMimeType,
  extractMetadata,
  thumbnailCachePath,
  keyframeCacheDir,
  dispatchAssetProcessingJobs,
  finalizeUploadedAsset,
} from '@/services/asset-service.js';
import { findOrCreateAlbumPathWithMeta } from '@/services/album-service.js';
import { getScanCleanupEmptyAlbums } from '@/services/settings-service.js';
import type { ScanJobData } from '@/queues/index.js';

const MEDIA_GLOB = '**/*.{jpg,jpeg,png,gif,webp,avif,heic,heif,mp4,mov,avi,mkv,webm,m4v}';

type ScanStats = {
  added: number;
  updated: number;
  removed: number;
  skipped: number;
};

async function scanUser(user: typeof users.$inferSelect): Promise<ScanStats> {
  const stats: ScanStats = { added: 0, updated: 0, removed: 0, skipped: 0 };
  const createdAlbumIds = new Set<string>();

  const userRoot = path.join(config.DATA_DIR, 'users', user.username);
  try {
    await fs.access(userRoot);
  } catch {
    // User root does not exist; nothing to scan.
    return stats;
  }

  const entries = await fg(MEDIA_GLOB, {
    cwd: userRoot,
    absolute: false,
    onlyFiles: true,
    caseSensitiveMatch: false,
  });

  const diskPaths = new Set(entries.map((e) => e.replace(/\\/g, '/')));
  const dbAssets = await db
    .select({
      id: assets.id,
      relativePath: assets.relativePath,
      fileSize: assets.fileSize,
      fileMtime: assets.fileMtime,
      checksum: assets.checksum,
      mimeType: assets.mimeType,
      albumId: assets.albumId,
      status: assets.status,
    })
    .from(assets)
    .where(eq(assets.ownerId, user.id));

  const dbPathToAsset = new Map(dbAssets.map((a) => [a.relativePath, a]));

  for (const relativePath of diskPaths) {
    const filePath = path.join(userRoot, relativePath);
    const mimeType = await resolveMediaMimeType(filePath, relativePath);
    const existing = dbPathToAsset.get(relativePath);
    const stat = await fs.stat(filePath);

    if (!existing) {
      // New file on disk -> create pending asset
      const checksum = await computeChecksum(filePath);
      const metadata = await extractMetadata(filePath, mimeType);
      const albumRelativePath = path.posix.dirname(relativePath);

      let albumId: string;
      try {
        const result = await findOrCreateAlbumPathWithMeta(user.id, albumRelativePath);
        albumId = result.id;
        if (result.created) {
          createdAlbumIds.add(albumId);
        }
      } catch {
        // File placed directly at user root; skip.
        continue;
      }

      const [asset] = await db
        .insert(assets)
        .values({
          ownerId: user.id,
          albumId,
          filename: path.posix.basename(relativePath),
          relativePath,
          fileSize: stat.size,
          mimeType,
          checksum,
          fileMtime: stat.mtime,
          metadata,
          status: 'pending',
        })
        .returning();

      await dispatchAssetProcessingJobs(asset, user.username);
      stats.added++;
      continue;
    }

    // Existing file: detect changes by mtime/size, confirm with checksum
    const storedMtime = new Date(existing.fileMtime).getTime();
    const mtimeChanged = stat.mtime.getTime() !== storedMtime;
    const sizeChanged = stat.size !== existing.fileSize;

    if (!mtimeChanged && !sizeChanged) {
      stats.skipped++;
      continue;
    }

    const newChecksum = await computeChecksum(filePath);
    if (newChecksum === existing.checksum) {
      // mtime/size changed but content did not; no need to reprocess
      stats.skipped++;
      continue;
    }

    const metadata = await extractMetadata(filePath, mimeType);
    await db
      .update(assets)
      .set({
        fileSize: stat.size,
        fileMtime: stat.mtime,
        checksum: newChecksum,
        mimeType,
        metadata,
        status: 'pending',
      })
      .where(eq(assets.id, existing.id));

    const [asset] = await db.select().from(assets).where(eq(assets.id, existing.id)).limit(1);
    if (asset) {
      await dispatchAssetProcessingJobs(asset, user.username);
    }
    stats.updated++;
  }

  // Files in DB not on disk -> mark orphaned
  const orphanedIds = dbAssets.filter((a) => !diskPaths.has(a.relativePath)).map((a) => a.id);
  if (orphanedIds.length > 0) {
    await db.update(assets).set({ status: 'orphaned' }).where(inArray(assets.id, orphanedIds));
    stats.removed += orphanedIds.length;
  }

  // Cleanup empty albums created by this scan when enabled (admin setting)
  const cleanupEmptyAlbums = await getScanCleanupEmptyAlbums();
  if (cleanupEmptyAlbums && createdAlbumIds.size > 0) {
    for (const albumId of createdAlbumIds) {
      const [asset] = await db
        .select({ id: assets.id })
        .from(assets)
        .where(eq(assets.albumId, albumId))
        .limit(1);
      const [child] = await db
        .select({ id: albums.id })
        .from(albums)
        .where(eq(albums.parentId, albumId))
        .limit(1);

      if (!asset && !child) {
        const [album] = await db.select().from(albums).where(eq(albums.id, albumId)).limit(1);
        if (album) {
          await db.delete(albums).where(eq(albums.id, albumId));
          const albumDir = path.join(config.DATA_DIR, 'users', user.username, album.relativePath);
          try {
            await fs.rmdir(albumDir);
          } catch {
            // Directory may not be empty or may already be gone; ignore.
          }
        }
      }
    }
  }

  return stats;
}

async function moveCache(data: Extract<ScanJobData, { type: 'cacheMove' }>): Promise<void> {
  const { username, oldRelativePath, newRelativePath } = data;

  // Thumbnail cache paths are based on ownerId and assetId, so they do not
  // change when an asset is moved. Only keyframe caches need to move.
  const oldKeyframes = keyframeCacheDir(username, oldRelativePath);
  const newKeyframes = keyframeCacheDir(username, newRelativePath);

  try {
    await fs.mkdir(path.dirname(newKeyframes), { recursive: true });
    await fs.rename(oldKeyframes, newKeyframes);
  } catch {
    // ignore missing
  }
}

async function cleanupCache(data: Extract<ScanJobData, { type: 'cacheCleanup' }>): Promise<void> {
  const { ownerId, assetId, username, relativePath } = data;
  const thumb640 = thumbnailCachePath(ownerId, assetId, '640');
  const thumb320 = thumbnailCachePath(ownerId, assetId, '320');
  const keyframes = keyframeCacheDir(username, relativePath);

  await fs.rm(thumb640, { force: true });
  await fs.rm(thumb320, { force: true });
  await fs.rm(keyframes, { recursive: true, force: true });
}

export async function processScanJob(
  data: ScanJobData
): Promise<{ scannedUsers: number; stats: ScanStats } | void> {
  switch (data.type) {
    case 'scan': {
      const emptyStats = (): ScanStats => ({ added: 0, updated: 0, removed: 0, skipped: 0 });
      const aggregateStats = (a: ScanStats, b: ScanStats): ScanStats => ({
        added: a.added + b.added,
        updated: a.updated + b.updated,
        removed: a.removed + b.removed,
        skipped: a.skipped + b.skipped,
      });

      if (data.userId) {
        const [user] = await db.select().from(users).where(eq(users.id, data.userId)).limit(1);
        if (user) {
          const stats = await scanUser(user);
          return { scannedUsers: 1, stats };
        }
        throw new Error(`User ${data.userId} not found`);
      }

      const allUsers = await db.select().from(users);
      let totalStats = emptyStats();
      for (const user of allUsers) {
        const stats = await scanUser(user);
        totalStats = aggregateStats(totalStats, stats);
      }
      return { scannedUsers: allUsers.length, stats: totalStats };
    }
    case 'cacheMove':
      await moveCache(data);
      return;
    case 'cacheCleanup':
      await cleanupCache(data);
      return;
    case 'finalizeUpload':
      await finalizeUploadedAsset(data.assetId);
      return;
    default:
      throw new Error('Unknown scan job type');
  }
}
