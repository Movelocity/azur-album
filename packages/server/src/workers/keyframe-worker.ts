import path from 'path';
import { eq } from 'drizzle-orm';
import type { Job, Queue } from 'bullmq';
import { db, assets, albums, keyframeCaches } from '@/db/index.js';
import {
  isVideo,
  keyframeCacheDir,
  generateAlbumCoverCollage,
} from '@/services/asset-service.js';
import { extractKeyframes } from '@/utils/keyframe-extractor.js';
import type { KeyframeJobData } from '@/queues/index.js';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function processKeyframeJob(
  job: Job<KeyframeJobData>,
  queue: Queue<KeyframeJobData>
): Promise<void> {
  const { assetId, filePath, relativePath, username } = job.data;

  const [asset] = await db
    .select({ mimeType: assets.mimeType, albumId: assets.albumId })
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

  const filename = path.basename(relativePath);
  const counts = await queue.getJobCounts('waiting', 'active', 'completed', 'failed');
  const current = Number(counts.active ?? 0);
  const total = current + Number(counts.waiting ?? 0);
  console.log(`Processing keyframes for ${filename} (${current}/${total})`);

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

    // If this album has no explicit cover, generate a collage from the
    // first keyframe(s) as the default cover.
    const [album] = await db
      .select({ coverAssetId: albums.coverAssetId })
      .from(albums)
      .where(eq(albums.id, asset.albumId))
      .limit(1);
    if (album && !album.coverAssetId && keyframes.length > 0) {
      const keyframePaths = keyframes.map((kf) => kf.outputPath);
      await generateAlbumCoverCollage(asset.albumId, keyframePaths);
    }

    await db.update(assets).set({ status: 'ready' }).where(eq(assets.id, assetId));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Keyframe extraction failed';
    await db.update(assets).set({ status: 'error' }).where(eq(assets.id, assetId));
    throw new Error(message);
  } finally {
    // Brief pause between videos to keep CPU usage low.
    await sleep(2000);
  }
}
