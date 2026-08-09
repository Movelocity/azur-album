import path from 'path';
import { eq } from 'drizzle-orm';
import { db, assets, keyframeCaches } from '@/db/index.js';
import { isVideo, keyframeCacheDir } from '@/services/asset-service.js';
import { extractKeyframes } from '@/utils/keyframe-extractor.js';
import { createLogger } from '@/logger.js';
import { getKeyframesEnabled } from '@/services/settings-service.js';
import type { KeyframeJobData, SqliteQueue } from '@/queues/index.js';

const logger = createLogger();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function processKeyframeJob(
  data: KeyframeJobData,
  queue: SqliteQueue<'keyframe'>
): Promise<void> {
  const { assetId, filePath, relativePath, username, force } = data;

  const keyframesEnabled = await getKeyframesEnabled();
  if (!keyframesEnabled && !force) {
    logger.info({ assetId }, 'keyframes disabled, skipping job');
    return;
  }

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

  const filename = path.basename(relativePath);
  const counts = await queue.getJobCounts('waiting', 'active', 'completed', 'failed');
  const current = Number(counts.active ?? 0);
  const total = current + Number(counts.waiting ?? 0);
  logger.info({ filename, current, total }, 'processing keyframes');

  try {
    const outputDir = keyframeCacheDir(username, relativePath);
    const keyframes = await extractKeyframes(filePath, outputDir);

    db.transaction((tx) => {
      tx.delete(keyframeCaches).where(eq(keyframeCaches.assetId, assetId)).run();

      if (keyframes.length > 0) {
        tx.insert(keyframeCaches)
          .values(
            keyframes.map((kf) => ({
              assetId,
              intervalIndex: kf.intervalIndex,
              cachePath: path.posix.join(username, relativePath, `${kf.intervalIndex}.webp`),
              selectedFrameTime: kf.selectedFrameTime,
              status: 'ready' as const,
            }))
          )
          .run();
      }
    });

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
