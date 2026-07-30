import path from 'path';
import fs from 'fs/promises';
import fg from 'fast-glob';
import { eq, inArray } from 'drizzle-orm';
import { config } from '@/config.js';
import { db, users, assets } from '@/db/index.js';
import {
  computeChecksum,
  getMimeType,
  extractMetadata,
  thumbnailCachePath,
  keyframeCacheDir,
} from '@/services/asset-service.js';
import { findOrCreateAlbumPath } from '@/services/album-service.js';
import type { ScanJobData } from '@/queues/index.js';

const MEDIA_GLOB = '**/*.{jpg,jpeg,png,gif,webp,avif,heic,heif,mp4,mov,avi,mkv,webm,m4v}';

async function scanUser(user: typeof users.$inferSelect): Promise<void> {
  const userRoot = path.join(config.DATA_DIR, 'users', user.username);
  try {
    await fs.access(userRoot);
  } catch {
    // User root does not exist; nothing to scan.
    return;
  }

  const entries = await fg(MEDIA_GLOB, {
    cwd: userRoot,
    absolute: false,
    onlyFiles: true,
    caseSensitiveMatch: false,
  });

  const diskPaths = new Set(entries.map((e) => e.replace(/\\/g, '/')));
  const dbAssets = await db
    .select({ id: assets.id, relativePath: assets.relativePath })
    .from(assets)
    .where(eq(assets.ownerId, user.id));

  const dbPathToId = new Map(dbAssets.map((a) => [a.relativePath, a.id]));

  // Files on disk not in DB -> create pending assets
  const newPaths = Array.from(diskPaths).filter((p) => !dbPathToId.has(p));
  for (const relativePath of newPaths) {
    const filePath = path.join(userRoot, relativePath);
    const stat = await fs.stat(filePath);
    const mimeType = getMimeType(relativePath);
    const checksum = await computeChecksum(filePath);
    const metadata = await extractMetadata(filePath, mimeType);
    const albumRelativePath = path.posix.dirname(relativePath);

    let albumId: string;
    try {
      albumId = await findOrCreateAlbumPath(user.id, albumRelativePath);
    } catch {
      // File placed directly at user root; skip.
      continue;
    }

    await db.insert(assets).values({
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
    });
  }

  // Files in DB not on disk -> mark orphaned
  const orphanedIds = dbAssets.filter((a) => !diskPaths.has(a.relativePath)).map((a) => a.id);
  if (orphanedIds.length > 0) {
    await db
      .update(assets)
      .set({ status: 'orphaned' })
      .where(inArray(assets.id, orphanedIds));
  }
}

async function moveCache(data: Extract<ScanJobData, { type: 'cacheMove' }>): Promise<void> {
  const { username, oldRelativePath, newRelativePath } = data;

  const oldThumb640 = thumbnailCachePath(username, oldRelativePath, '640');
  const newThumb640 = thumbnailCachePath(username, newRelativePath, '640');
  const oldThumb320 = thumbnailCachePath(username, oldRelativePath, '320');
  const newThumb320 = thumbnailCachePath(username, newRelativePath, '320');
  const oldKeyframes = keyframeCacheDir(username, oldRelativePath);
  const newKeyframes = keyframeCacheDir(username, newRelativePath);

  await fs.mkdir(path.dirname(newThumb640), { recursive: true });
  for (const [src, dst] of [
    [oldThumb640, newThumb640],
    [oldThumb320, newThumb320],
  ] as const) {
    try {
      await fs.rename(src, dst);
    } catch {
      // ignore missing
    }
  }

  try {
    await fs.mkdir(path.dirname(newKeyframes), { recursive: true });
    await fs.rename(oldKeyframes, newKeyframes);
  } catch {
    // ignore missing
  }
}

async function cleanupCache(data: Extract<ScanJobData, { type: 'cacheCleanup' }>): Promise<void> {
  const { username, relativePath } = data;
  const thumb640 = thumbnailCachePath(username, relativePath, '640');
  const thumb320 = thumbnailCachePath(username, relativePath, '320');
  const keyframes = keyframeCacheDir(username, relativePath);

  await fs.rm(thumb640, { force: true });
  await fs.rm(thumb320, { force: true });
  await fs.rm(keyframes, { recursive: true, force: true });
}

export async function processScanJob(data: ScanJobData): Promise<{ scannedUsers: number } | void> {
  switch (data.type) {
    case 'scan': {
      if (data.userId) {
        const [user] = await db.select().from(users).where(eq(users.id, data.userId)).limit(1);
        if (user) {
          await scanUser(user);
          return { scannedUsers: 1 };
        }
        throw new Error(`User ${data.userId} not found`);
      }

      const allUsers = await db.select().from(users);
      for (const user of allUsers) {
        await scanUser(user);
      }
      return { scannedUsers: allUsers.length };
    }
    case 'cacheMove':
      await moveCache(data);
      return;
    case 'cacheCleanup':
      await cleanupCache(data);
      return;
    default:
      throw new Error('Unknown scan job type');
  }
}
