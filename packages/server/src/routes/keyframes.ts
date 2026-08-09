import path from 'path';
import fs from 'fs/promises';
import { createReadStream } from 'fs';
import type { FastifyPluginAsync, FastifyReply } from 'fastify';
import { z } from 'zod';
import { eq, and } from 'drizzle-orm';
import { requireAuth, requireAdmin } from '@/middleware/auth.js';
import { db, assets, keyframeCaches, users } from '@/db/index.js';
import { isVideo, keyframeCacheDir, keyframeSampleDir } from '@/services/asset-service.js';
import { buildAlbumPath } from '@/services/album-service.js';
import { keyframeQueue } from '@/queues/index.js';
import {
  KEYFRAME_SELECT_MAX,
  KEYFRAME_SELECT_MIN,
  extractIntervalSamples,
  getVideoDuration,
  readIntervalSampleMeta,
} from '@/utils/keyframe-extractor.js';
import { validateUuidParams } from '@/utils/validate-params.js';

const generateBodySchema = z.object({
  assetId: z.string().uuid(),
});

const samplesBodySchema = z.object({
  intervalSeconds: z.number().positive().max(3600),
});

const fromSamplesBodySchema = z.object({
  indices: z
    .array(z.number().int().nonnegative())
    .min(KEYFRAME_SELECT_MIN)
    .max(KEYFRAME_SELECT_MAX),
});

type OwnedVideo = {
  asset: typeof assets.$inferSelect;
  username: string;
  filePath: string;
};

async function loadOwnedVideo(
  assetId: string,
  ownerId: string,
  reply: FastifyReply
): Promise<OwnedVideo | null> {
  const [asset] = await db
    .select()
    .from(assets)
    .where(and(eq(assets.id, assetId), eq(assets.ownerId, ownerId)))
    .limit(1);
  if (!asset) {
    reply.status(404).send({
      success: false,
      error: { code: 'ASSET_NOT_FOUND', message: 'Asset not found' },
    });
    return null;
  }

  if (!isVideo(asset.mimeType)) {
    reply.status(400).send({
      success: false,
      error: { code: 'NOT_VIDEO', message: 'Asset is not a video' },
    });
    return null;
  }

  const [owner] = await db
    .select({ username: users.username })
    .from(users)
    .where(eq(users.id, ownerId))
    .limit(1);
  if (!owner) {
    reply.status(404).send({
      success: false,
      error: { code: 'USER_NOT_FOUND', message: 'Owner not found' },
    });
    return null;
  }

  return {
    asset,
    username: owner.username,
    filePath: buildAlbumPath(owner, asset.relativePath),
  };
}

async function resolveDuration(asset: typeof assets.$inferSelect, filePath: string): Promise<number> {
  if (typeof asset.metadata === 'object' && asset.metadata && 'duration' in asset.metadata) {
    const metaDuration = (asset.metadata as { duration?: number }).duration;
    if (typeof metaDuration === 'number' && Number.isFinite(metaDuration) && metaDuration > 0) {
      return metaDuration;
    }
  }
  try {
    return await getVideoDuration(filePath);
  } catch {
    return 0;
  }
}

async function enqueueKeyframeJob(params: {
  assetId: string;
  filePath: string;
  relativePath: string;
  username: string;
  force: boolean;
}): Promise<{ jobId: string }> {
  try {
    await fs.access(params.filePath);
  } catch {
    throw Object.assign(new Error('Original video file not found'), { code: 'FILE_NOT_FOUND' });
  }

  const job = await keyframeQueue.add('generate', {
    assetId: params.assetId,
    filePath: params.filePath,
    relativePath: params.relativePath,
    username: params.username,
    force: params.force,
  });
  return { jobId: job.id };
}

const keyframeRoutes: FastifyPluginAsync = async (fastify): Promise<void> => {
  fastify.addHook('onRequest', validateUuidParams);

  fastify.get('/assets/:id/keyframes', { onRequest: [requireAuth] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const owned = await loadOwnedVideo(id, request.user!.id, reply);
    if (!owned) return;

    const duration = await resolveDuration(owned.asset, owned.filePath);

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

  fastify.post(
    '/assets/:id/keyframes/generate',
    { onRequest: [requireAuth] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const owned = await loadOwnedVideo(id, request.user!.id, reply);
      if (!owned) return;

      try {
        const result = await enqueueKeyframeJob({
          assetId: id,
          filePath: owned.filePath,
          relativePath: owned.asset.relativePath,
          username: owned.username,
          force: true,
        });
        return reply.send({ success: true, data: result });
      } catch (err) {
        const code = (err as { code?: string }).code;
        if (code === 'FILE_NOT_FOUND') {
          return reply.status(404).send({
            success: false,
            error: { code: 'FILE_NOT_FOUND', message: 'Original video file not found' },
          });
        }
        throw err;
      }
    }
  );

  fastify.get(
    '/assets/:id/keyframes/jobs/:jobId',
    { onRequest: [requireAuth] },
    async (request, reply) => {
      const { id, jobId } = request.params as { id: string; jobId: string };
      const owned = await loadOwnedVideo(id, request.user!.id, reply);
      if (!owned) return;

      const job = await keyframeQueue.getJob(jobId);
      if (!job || job.data.assetId !== id) {
        return reply.status(404).send({
          success: false,
          error: { code: 'JOB_NOT_FOUND', message: 'Keyframe job not found' },
        });
      }

      return reply.send({
        success: true,
        data: {
          jobId: job.id,
          status: await job.getState(),
          progress: job.progress,
          failedReason: job.failedReason ?? null,
        },
      });
    }
  );

  fastify.post(
    '/assets/:id/keyframes/samples',
    { onRequest: [requireAuth] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const parseResult = samplesBodySchema.safeParse(request.body);
      if (!parseResult.success) {
        return reply.status(400).send({
          success: false,
          error: { code: 'INVALID_INPUT', message: 'intervalSeconds must be a positive number' },
        });
      }

      const owned = await loadOwnedVideo(id, request.user!.id, reply);
      if (!owned) return;

      try {
        await fs.access(owned.filePath);
      } catch {
        return reply.status(404).send({
          success: false,
          error: { code: 'FILE_NOT_FOUND', message: 'Original video file not found' },
        });
      }

      const sampleDir = keyframeSampleDir(owned.username, owned.asset.relativePath);
      try {
        const meta = await extractIntervalSamples(
          owned.filePath,
          sampleDir,
          parseResult.data.intervalSeconds
        );
        return reply.send({ success: true, data: meta });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to extract sample frames';
        return reply.status(400).send({
          success: false,
          error: { code: 'SAMPLE_EXTRACT_FAILED', message },
        });
      }
    }
  );

  fastify.get(
    '/assets/:id/keyframes/samples',
    { onRequest: [requireAuth] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const owned = await loadOwnedVideo(id, request.user!.id, reply);
      if (!owned) return;

      const sampleDir = keyframeSampleDir(owned.username, owned.asset.relativePath);
      const meta = await readIntervalSampleMeta(sampleDir);
      if (!meta) {
        return reply.status(404).send({
          success: false,
          error: { code: 'SAMPLES_NOT_FOUND', message: 'No sample frames available' },
        });
      }
      return reply.send({ success: true, data: meta });
    }
  );

  fastify.get(
    '/assets/:id/keyframes/samples/:index/image',
    { onRequest: [requireAuth] },
    async (request, reply) => {
      const { id, index } = request.params as { id: string; index: string };
      const sampleIndex = Number(index);
      if (!Number.isFinite(sampleIndex) || sampleIndex < 0 || String(sampleIndex) !== index) {
        return reply.status(400).send({
          success: false,
          error: { code: 'INVALID_INPUT', message: 'Invalid sample index' },
        });
      }

      const owned = await loadOwnedVideo(id, request.user!.id, reply);
      if (!owned) return;

      const sampleDir = keyframeSampleDir(owned.username, owned.asset.relativePath);
      const meta = await readIntervalSampleMeta(sampleDir);
      if (!meta || sampleIndex >= meta.count) {
        return reply.status(404).send({
          success: false,
          error: { code: 'SAMPLE_NOT_FOUND', message: 'Sample frame not found' },
        });
      }

      const filePath = path.join(sampleDir, `${sampleIndex}.webp`);
      try {
        await fs.access(filePath);
      } catch {
        return reply.status(404).send({
          success: false,
          error: { code: 'FILE_NOT_FOUND', message: 'Sample image not found' },
        });
      }

      reply.type('image/webp');
      return reply.send(createReadStream(filePath));
    }
  );

  fastify.post(
    '/assets/:id/keyframes/from-samples',
    { onRequest: [requireAuth] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const parseResult = fromSamplesBodySchema.safeParse(request.body);
      if (!parseResult.success) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'INVALID_INPUT',
            message: `Select between ${KEYFRAME_SELECT_MIN} and ${KEYFRAME_SELECT_MAX} frames`,
          },
        });
      }

      const owned = await loadOwnedVideo(id, request.user!.id, reply);
      if (!owned) return;

      const indices = [...new Set(parseResult.data.indices)].sort((a, b) => a - b);
      if (indices.length < KEYFRAME_SELECT_MIN || indices.length > KEYFRAME_SELECT_MAX) {
        return reply.status(400).send({
          success: false,
          error: {
            code: 'INVALID_INPUT',
            message: `Select between ${KEYFRAME_SELECT_MIN} and ${KEYFRAME_SELECT_MAX} unique frames`,
          },
        });
      }

      const sampleDir = keyframeSampleDir(owned.username, owned.asset.relativePath);
      const meta = await readIntervalSampleMeta(sampleDir);
      if (!meta) {
        return reply.status(404).send({
          success: false,
          error: { code: 'SAMPLES_NOT_FOUND', message: 'No sample frames available' },
        });
      }

      for (const sampleIndex of indices) {
        if (sampleIndex >= meta.count) {
          return reply.status(400).send({
            success: false,
            error: { code: 'INVALID_INPUT', message: `Sample index out of range: ${sampleIndex}` },
          });
        }
      }

      const outputDir = keyframeCacheDir(owned.username, owned.asset.relativePath);
      await fs.mkdir(outputDir, { recursive: true });

      // Remove previous keyframe images (keep samples/ intact until we finish).
      const existing = await fs.readdir(outputDir).catch(() => [] as string[]);
      for (const name of existing) {
        if (name === 'samples') continue;
        await fs.rm(path.join(outputDir, name), { recursive: true, force: true });
      }

      const rows: Array<{
        assetId: string;
        intervalIndex: number;
        cachePath: string;
        selectedFrameTime: number;
        status: 'ready';
      }> = [];

      for (let i = 0; i < indices.length; i++) {
        const sampleIndex = indices[i];
        const source = path.join(sampleDir, `${sampleIndex}.webp`);
        const dest = path.join(outputDir, `${i}.webp`);
        await fs.copyFile(source, dest);
        rows.push({
          assetId: id,
          intervalIndex: i,
          cachePath: path.posix.join(owned.username, owned.asset.relativePath, `${i}.webp`),
          selectedFrameTime: meta.timestamps[sampleIndex] ?? sampleIndex * meta.intervalSeconds,
          status: 'ready',
        });
      }

      db.transaction((tx) => {
        tx.delete(keyframeCaches).where(eq(keyframeCaches.assetId, id)).run();
        tx.insert(keyframeCaches).values(rows).run();
      });

      await fs.rm(sampleDir, { recursive: true, force: true });

      return reply.send({
        success: true,
        data: {
          count: rows.length,
          keyframes: rows.map((row) => ({
            intervalIndex: row.intervalIndex,
            selectedFrameTime: row.selectedFrameTime,
            status: row.status,
          })),
        },
      });
    }
  );

  fastify.delete(
    '/assets/:id/keyframes/samples',
    { onRequest: [requireAuth] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const owned = await loadOwnedVideo(id, request.user!.id, reply);
      if (!owned) return;

      const sampleDir = keyframeSampleDir(owned.username, owned.asset.relativePath);
      await fs.rm(sampleDir, { recursive: true, force: true });
      return reply.send({ success: true, data: { id } });
    }
  );

  // Registered after /samples/:index/image so "samples" is not captured as :index.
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
    const owned = await loadOwnedVideo(id, request.user!.id, reply);
    if (!owned) return;

    const cacheDir = keyframeCacheDir(owned.username, owned.asset.relativePath);
    await fs.rm(cacheDir, { recursive: true, force: true });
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

      try {
        const result = await enqueueKeyframeJob({
          assetId,
          filePath: buildAlbumPath(owner, asset.relativePath),
          relativePath: asset.relativePath,
          username: owner.username,
          force: true,
        });
        return reply.send({ success: true, data: result });
      } catch (err) {
        const code = (err as { code?: string }).code;
        if (code === 'FILE_NOT_FOUND') {
          return reply.status(404).send({
            success: false,
            error: { code: 'FILE_NOT_FOUND', message: 'Original video file not found' },
          });
        }
        throw err;
      }
    }
  );
};

export default keyframeRoutes;
