import fs from 'fs/promises';
import { eq } from 'drizzle-orm';
import { db, assets } from '@/db/index.js';
import {
  generateThumbnails,
  isImage,
  isVideo,
  resolveMediaMimeType,
  thumbnailCachePath,
} from '@/services/asset-service.js';
import type { ThumbnailJobData } from '@/queues/index.js';

export async function processThumbnailJob(data: ThumbnailJobData): Promise<void> {
  const { assetId, ownerId, filePath } = data;

  const [asset] = await db
    .select({ mimeType: assets.mimeType, filename: assets.filename })
    .from(assets)
    .where(eq(assets.id, assetId))
    .limit(1);
  if (!asset) {
    throw new Error(`Asset ${assetId} not found`);
  }

  const mimeType = await resolveMediaMimeType(filePath, asset.filename);
  if (mimeType !== asset.mimeType) {
    await db.update(assets).set({ mimeType }).where(eq(assets.id, assetId));
  }

  if (!isImage(mimeType) && !isVideo(mimeType)) {
    // Thumbnails are only generated for images and videos.
    return;
  }

  const thumb640 = thumbnailCachePath(ownerId, assetId, '640');
  const thumb320 = thumbnailCachePath(ownerId, assetId, '320');

  try {
    const [has640, has320] = await Promise.all([
      fs.access(thumb640).then(() => true).catch(() => false),
      fs.access(thumb320).then(() => true).catch(() => false),
    ]);

    if (has640 && has320) {
      await db.update(assets).set({ status: 'ready' }).where(eq(assets.id, assetId));
      return;
    }

    await generateThumbnails(filePath, ownerId, assetId);

    const thumb320Exists = await fs.access(thumb320).then(() => true).catch(() => false);
    if (thumb320Exists) {
      await db.update(assets).set({ status: 'ready' }).where(eq(assets.id, assetId));
    } else {
      await db.update(assets).set({ status: 'error' }).where(eq(assets.id, assetId));
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Thumbnail generation failed';
    await db
      .update(assets)
      .set({ status: 'error' })
      .where(eq(assets.id, assetId));
    throw new Error(message);
  }
}
