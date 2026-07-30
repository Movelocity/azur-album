import path from 'path';
import { eq } from 'drizzle-orm';
import { db, assets, keyframeCaches } from '@/db/index.js';
import { isVideo, keyframeCacheDir } from '@/services/asset-service.js';
import { extractKeyframes } from '@/utils/keyframe-extractor.js';
import type { KeyframeJobData } from '@/queues/index.js';

export async function processKeyframeJob(data: KeyframeJobData): Promise<void> {
  const { assetId, filePath, relativePath, username } = data;

  const [asset] = await db
    .select({ mimeType: assets.mimeType })
    .from(assets)
    .where(eq(assets.id, assetId))
    .limit(1);

  if (!asset) {
    throw new Error(`Asset ${assetId} not found`);
  }

  if (!isVideo(asset.mimeType)) {
    // Keyframes only apply to video assets.
    return;
  }

  try {
    const outputDir = keyframeCacheDir(username, relativePath);
    const keyframes = await extractKeyframes(filePath, outputDir);

    await db.transaction(async (tx) => {
      await tx.delete(keyframeCaches).where(eq(keyframeCaches.assetId, assetId));

      if (keyframes.length > 0) {
        await tx.insert(keyframeCaches).values(
          keyframes.map((kf) => ({
            assetId,
            intervalIndex: kf.intervalIndex,
            cachePath: path.posix.join(username, relativePath, `${kf.intervalIndex}.webp`),
            selectedFrameTime: kf.selectedFrameTime,
            status: 'ready' as const,
          }))
        );
      }
    });

    await db.update(assets).set({ status: 'ready' }).where(eq(assets.id, assetId));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Keyframe extraction failed';
    await db.update(assets).set({ status: 'error' }).where(eq(assets.id, assetId));
    throw new Error(message);
  }
}
