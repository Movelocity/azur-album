import path from 'path';
import fs from 'fs/promises';
import { createReadStream } from 'fs';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { eq, and } from 'drizzle-orm';
import { requireAuth, requireAdmin } from '@/middleware/auth.js';
import { db, assets, keyframeCaches, users } from '@/db/index.js';
import { isVideo, keyframeCacheDir } from '@/services/asset-service.js';
import { buildAlbumPath } from '@/services/album-service.js';
import { keyframeQueue } from '@/queues/index.js';
import { getVideoDuration } from '@/utils/keyframe-extractor.js';
import { validateUuidParams } from '@/utils/validate-params.js';

const generateBodySchema = z.object({
  assetId: z.string().uuid(),
});

const keyframeRoutes: FastifyPluginAsync = async (fastify): Promise<void> => {
  fastify.addHook('onRequest', validateUuidParams);

  fastify.get('/assets/:id/keyframes', { onRequest: [requireAuth] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const ownerId = request.user!.id;

    const [asset] = await db
      .select()
      .from(assets)
      .where(and(eq(assets.id, id), eq(assets.ownerId, ownerId)))
      .limit(1);
    if (!asset) {
      return reply.status(404).send({
        success: false,
        error: { code: 'ASSET_NOT_FOUND', message: 'Asset not found' },
      });
    }

    if (!isVideo(asset.mimeType)) {
      return reply.status(400).send({
        success: false,
        error: { code: 'NOT_VIDEO', message: 'Asset is not a video' },
      });
    }

    const [owner] = await db
      .select({ username: users.username })
      .from(users)
      .where(eq(users.id, ownerId))
      .limit(1);

    let duration = 0;
    if (typeof asset.metadata === 'object' && asset.metadata && 'duration' in asset.metadata) {
      const metaDuration = (asset.metadata as { duration?: number }).duration;
      if (typeof metaDuration === 'number' && Number.isFinite(metaDuration) && metaDuration > 0) {
        duration = metaDuration;
      }
    }

    if (duration === 0 && owner) {
      const filePath = buildAlbumPath(owner, asset.relativePath);
      try {
        duration = await getVideoDuration(filePath);
      } catch {
        duration = 0;
      }
    }

    const rows = await db
      .select({
        id: keyframeCaches.id,
        intervalIndex: keyframeCaches.intervalIndex,
        selectedFrameTime: keyframeCaches.selectedFrameTime,
        cachePath: keyframeCaches.cachePath,
        status: keyframeCaches.status,
      })
      .from(keyframeCaches)
      .where(eq(keyframeCaches.assetId, id))
      .orderBy(keyframeCaches.intervalIndex);

    return reply.send({ success: true, data: { keyframes: rows, duration } });
  });

  fastify.get('/assets/:id/keyframes/:index/image', { onRequest: [requireAuth] }, async (request, reply) => {
    const { id, index } = request.params as { id: string; index: string };
    const ownerId = request.user!.id;

    const intervalIndex = Number(index);
    if (!Number.isFinite(intervalIndex) || intervalIndex < 0 || String(intervalIndex) !== index) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid keyframe index' },
      });
    }

    const [asset] = await db
      .select()
      .from(assets)
      .where(and(eq(assets.id, id), eq(assets.ownerId, ownerId)))
      .limit(1);
    if (!asset) {
      return reply.status(404).send({
        success: false,
        error: { code: 'ASSET_NOT_FOUND', message: 'Asset not found' },
      });
    }

    const [keyframe] = await db
      .select({ cachePath: keyframeCaches.cachePath })
      .from(keyframeCaches)
      .where(and(eq(keyframeCaches.assetId, id), eq(keyframeCaches.intervalIndex, intervalIndex)))
      .limit(1);
    if (!keyframe) {
      return reply.status(404).send({
        success: false,
        error: { code: 'KEYFRAME_NOT_FOUND', message: 'Keyframe not found' },
      });
    }

    const [owner] = await db
      .select({ username: users.username })
      .from(users)
      .where(eq(users.id, ownerId))
      .limit(1);
    if (!owner) {
      return reply.status(404).send({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'Owner not found' },
      });
    }

    const filePath = path.join(keyframeCacheDir(owner.username, asset.relativePath), `${intervalIndex}.webp`);
    try {
      await fs.access(filePath);
    } catch {
      return reply.status(404).send({
        success: false,
        error: { code: 'FILE_NOT_FOUND', message: 'Keyframe image not found' },
      });
    }

    reply.type('image/webp');
    return reply.send(createReadStream(filePath));
  });

  fastify.delete('/assets/:id/keyframes', { onRequest: [requireAuth] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const ownerId = request.user!.id;

    const [asset] = await db
      .select()
      .from(assets)
      .where(and(eq(assets.id, id), eq(assets.ownerId, ownerId)))
      .limit(1);
    if (!asset) {
      return reply.status(404).send({
        success: false,
        error: { code: 'ASSET_NOT_FOUND', message: 'Asset not found' },
      });
    }

    const [owner] = await db
      .select({ username: users.username })
      .from(users)
      .where(eq(users.id, ownerId))
      .limit(1);

    if (owner) {
      const cacheDir = keyframeCacheDir(owner.username, asset.relativePath);
      await fs.rm(cacheDir, { recursive: true, force: true });
    }

    await db.delete(keyframeCaches).where(eq(keyframeCaches.assetId, id));

    return reply.send({ success: true, data: { id } });
  });

  fastify.post(
    '/admin/keyframes/generate',
    { onRequest: [requireAdmin] },
    async (request, reply) => {
      const parseResult = generateBodySchema.safeParse(request.body);
      if (!parseResult.success) {
        return reply.status(400).send({
          success: false,
          error: { code: 'INVALID_INPUT', message: 'Invalid request body' },
        });
      }

      const { assetId } = parseResult.data;
      const [asset] = await db.select().from(assets).where(eq(assets.id, assetId)).limit(1);
      if (!asset) {
        return reply.status(404).send({
          success: false,
          error: { code: 'ASSET_NOT_FOUND', message: 'Asset not found' },
        });
      }

      if (!isVideo(asset.mimeType)) {
        return reply.status(400).send({
          success: false,
          error: { code: 'NOT_VIDEO', message: 'Asset is not a video' },
        });
      }

      const [owner] = await db
        .select({ username: users.username })
        .from(users)
        .where(eq(users.id, asset.ownerId))
        .limit(1);
      if (!owner) {
        return reply.status(404).send({
          success: false,
          error: { code: 'USER_NOT_FOUND', message: 'Owner not found' },
        });
      }

      const filePath = buildAlbumPath(owner, asset.relativePath);
      try {
        await fs.access(filePath);
      } catch {
        return reply.status(404).send({
          success: false,
          error: { code: 'FILE_NOT_FOUND', message: 'Original video file not found' },
        });
      }

      const job = await keyframeQueue.add('generate', {
        assetId,
        filePath,
        relativePath: asset.relativePath,
        username: owner.username,
      });

      return reply.send({ success: true, data: { jobId: job.id } });
    }
  );
};

export default keyframeRoutes;
