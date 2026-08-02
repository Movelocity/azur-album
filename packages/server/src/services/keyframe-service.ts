import { eq } from 'drizzle-orm';
import { db, assets, users } from '@/db/index.js';
import { buildAlbumPath } from '@/services/album-service.js';
import { isVideo } from '@/services/asset-service.js';
import { keyframeQueue } from '@/queues/index.js';

export async function enqueueKeyframeJobsForVideos(options?: {
  userId?: string;
}): Promise<{ enqueued: number; scannedUsers: number }> {
  const userRows = options?.userId
    ? await db
        .select({ id: users.id, username: users.username })
        .from(users)
        .where(eq(users.id, options.userId))
    : await db.select({ id: users.id, username: users.username }).from(users);

  if (options?.userId && userRows.length === 0) {
    return { enqueued: 0, scannedUsers: 0 };
  }

  let enqueued = 0;

  for (const user of userRows) {
    const userAssets = await db.select().from(assets).where(eq(assets.ownerId, user.id));
    const videoAssets = userAssets.filter((asset) => isVideo(asset.mimeType));

    for (const asset of videoAssets) {
      const filePath = buildAlbumPath(user, asset.relativePath);
      try {
        await keyframeQueue.add('generate', {
          assetId: asset.id,
          filePath,
          relativePath: asset.relativePath,
          username: user.username,
        });
        enqueued++;
      } catch {
        // Skip jobs that fail to enqueue and continue with the rest.
      }
    }
  }

  return { enqueued, scannedUsers: userRows.length };
}
