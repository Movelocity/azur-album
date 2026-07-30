import { eq } from 'drizzle-orm';
import { db, assets } from '@/db/index.js';
import { generateThumbnails, isImage } from '@/services/asset-service.js';
import type { ThumbnailJobData } from '@/queues/index.js';

export async function processThumbnailJob(data: ThumbnailJobData): Promise<void> {
  const { assetId, ownerId, filePath } = data;

  const [asset] = await db.select({ mimeType: assets.mimeType }).from(assets).where(eq(assets.id, assetId)).limit(1);
  if (!asset) {
    throw new Error(`Asset ${assetId} not found`);
  }

  if (!isImage(asset.mimeType)) {
    // Thumbnails are only generated for images; videos are handled by keyframe worker.
    return;
  }

  try {
    await generateThumbnails(filePath, ownerId, assetId);
    await db.update(assets).set({ status: 'ready' }).where(eq(assets.id, assetId));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Thumbnail generation failed';
    await db
      .update(assets)
      .set({ status: 'error' })
      .where(eq(assets.id, assetId));
    throw new Error(message);
  }
}
