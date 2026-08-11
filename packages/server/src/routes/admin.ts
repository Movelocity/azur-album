import path from 'path';
import os from 'os';
import fs from 'fs/promises';
import type { Stats } from 'fs';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import fg from 'fast-glob';
import { eq } from 'drizzle-orm';
import { requireAdmin } from '@/middleware/auth.js';
import { config } from '@/config.js';
import { db, users, assets } from '@/db/index.js';
import {
  computeChecksum,
  getMimeType,
  extractMetadata,
  isImage,
  isVideo,
  dispatchAssetProcessingJobs,
} from '@/services/asset-service.js';

const generateForUserBodySchema = z.object({
  userId: z.string().uuid().optional(),
});

const settingsBodySchema = z
  .object({
    keyframesEnabled: z.boolean().optional(),
    scanCleanupEmptyAlbums: z.boolean().optional(),
  })
  .refine(
    (body) => body.keyframesEnabled !== undefined || body.scanCleanupEmptyAlbums !== undefined,
    { message: 'At least one setting is required' }
  );

const rescanKeyframesBodySchema = z.object({
  userId: z.string().uuid().optional(),
});
import { findOrCreateAlbumPath, buildAlbumPath } from '@/services/album-service.js';
import { scanQueue, keyframeQueue } from '@/queues/index.js';
import { validateUuidParams } from '@/utils/validate-params.js';
import {
  getSystemSettings,
  updateSystemSettings,
} from '@/services/settings-service.js';
import { enqueueKeyframeJobsForVideos } from '@/services/keyframe-service.js';

const scanBodySchema = z.object({
  userId: z.string().uuid().optional(),
});

const importBodySchema = z.object({
  userId: z.string().uuid(),
  sourcePath: z.string().min(1),
  targetAlbumPath: z.string().min(1),
  mode: z.enum(['copy', 'move']).default('copy'),
});

const MEDIA_GLOB = '**/*.{jpg,jpeg,png,gif,webp,avif,heic,heif,mp4,mov,avi,mkv,webm,m4v}';

function getLanAddresses(): { address: string; interfaceName: string }[] {
  const interfaces = os.networkInterfaces();
  const results: { address: string; interfaceName: string }[] = [];
  for (const [interfaceName, addrs] of Object.entries(interfaces)) {
    if (!addrs) continue;
    for (const addr of addrs) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      results.push({ address: addr.address, interfaceName });
    }
  }
  return results;
}

function isWithinDataDir(resolvedPath: string): boolean {
  const dataDir = path.resolve(config.DATA_DIR);
  const normalized = path.resolve(resolvedPath);
  if (normalized === dataDir) {
    return true;
  }
  return normalized.startsWith(dataDir + path.sep);
}

function hasNullByte(value: string): boolean {
  return value.includes('\0');
}

async function uniqueFilename(dir: string, filename: string): Promise<string> {
  const base = path.parse(filename).name;
  const ext = path.parse(filename).ext;
  let candidate = filename;
  let counter = 1;
  while (true) {
    try {
      await fs.access(path.join(dir, candidate));
      candidate = `${base}_${counter}${ext}`;
      counter++;
    } catch {
      return candidate;
    }
  }
}

async function importFile(
  sourcePath: string,
  user: typeof users.$inferSelect,
  targetAlbumPath: string,
  mode: 'copy' | 'move'
): Promise<{ assetId: string; relativePath: string } | null> {
  const mimeType = getMimeType(sourcePath);
  if (!isImage(mimeType) && !isVideo(mimeType)) {
    return null;
  }

  const albumId = await findOrCreateAlbumPath(user.id, targetAlbumPath);
  const targetDir = buildAlbumPath(user, targetAlbumPath);
  await fs.mkdir(targetDir, { recursive: true });

  const filename = await uniqueFilename(targetDir, path.basename(sourcePath));
  const relativePath = path.posix.join(targetAlbumPath, filename);
  const targetFilePath = buildAlbumPath(user, relativePath);

  if (mode === 'move') {
    await fs.rename(sourcePath, targetFilePath);
  } else {
    await fs.copyFile(sourcePath, targetFilePath);
  }

  const stat = await fs.stat(targetFilePath);
  const checksum = await computeChecksum(targetFilePath);
  const metadata = await extractMetadata(targetFilePath, mimeType);

  const [asset] = await db
    .insert(assets)
    .values({
      ownerId: user.id,
      albumId,
      filename,
      relativePath,
      fileSize: stat.size,
      mimeType,
      checksum,
      fileMtime: stat.mtime,
      metadata,
      status: 'pending',
    })
    .returning({ id: assets.id, mimeType: assets.mimeType, relativePath: assets.relativePath });

  return { assetId: asset.id, relativePath: asset.relativePath };
}

async function importDirectory(
  sourcePath: string,
  user: typeof users.$inferSelect,
  targetAlbumPath: string,
  mode: 'copy' | 'move'
): Promise<{ assetId: string; relativePath: string }[]> {
  const files = await fg(MEDIA_GLOB, {
    cwd: sourcePath,
    absolute: false,
    onlyFiles: true,
    caseSensitiveMatch: false,
  });

  const results: { assetId: string; relativePath: string }[] = [];
  for (const relativeFile of files) {
    const filePath = path.join(sourcePath, relativeFile);
    const relativeSubdir = path.posix.dirname(relativeFile.replace(/\\/g, '/'));
    const albumPath =
      relativeSubdir === '.' ? targetAlbumPath : path.posix.join(targetAlbumPath, relativeSubdir);

    const imported = await importFile(filePath, user, albumPath, mode);
    if (imported) {
      results.push(imported);
    }
  }
  return results;
}

const adminRoutes: FastifyPluginAsync = async (fastify): Promise<void> => {
  fastify.addHook('onRequest', validateUuidParams);

  fastify.get('/system', { onRequest: [requireAdmin] }, async (_request, reply) => {
    const settings = await getSystemSettings();
    return reply.send({
      success: true,
      data: {
        dataDir: path.resolve(config.DATA_DIR),
        ...settings,
      },
    });
  });

  fastify.get('/server-info', { onRequest: [requireAdmin] }, async (_request, reply) => {
    const lanAddresses = getLanAddresses();
    return reply.send({
      success: true,
      data: {
        port: config.PORT,
        lanAddresses,
        urls: lanAddresses.map((item) => `http://${item.address}:${config.PORT}`),
      },
    });
  });

  fastify.get('/settings', { onRequest: [requireAdmin] }, async (_request, reply) => {
    const settings = await getSystemSettings();
    return reply.send({ success: true, data: settings });
  });

  fastify.patch('/settings', { onRequest: [requireAdmin] }, async (request, reply) => {
    const parseResult = settingsBodySchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid settings data' },
      });
    }

    const settings = await updateSystemSettings(parseResult.data);
    return reply.send({ success: true, data: settings });
  });

  fastify.post('/scan', { onRequest: [requireAdmin] }, async (request, reply) => {
    const parseResult = scanBodySchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid scan data' },
      });
    }

    if (parseResult.data.userId) {
      const [user] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, parseResult.data.userId))
        .limit(1);
      if (!user) {
        return reply.status(404).send({
          success: false,
          error: { code: 'USER_NOT_FOUND', message: 'User not found' },
        });
      }
    }

    const job = await scanQueue.add('scan', { type: 'scan', userId: parseResult.data.userId });
    return reply.send({ success: true, data: { jobId: job.id } });
  });

  fastify.get('/scan/:jobId', { onRequest: [requireAdmin] }, async (request, reply) => {
    const { jobId } = request.params as { jobId: string };
    const job = await scanQueue.getJob(jobId);
    if (!job) {
      return reply.status(404).send({
        success: false,
        error: { code: 'JOB_NOT_FOUND', message: 'Scan job not found' },
      });
    }

    const state = await job.getState();
    return reply.send({
      success: true,
      data: {
        jobId: job.id,
        state,
        progress: job.progress,
        result: job.returnvalue,
        failedReason: job.failedReason,
      },
    });
  });

  fastify.post('/import', { onRequest: [requireAdmin] }, async (request, reply) => {
    const parseResult = importBodySchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid import data' },
      });
    }

    const { userId, sourcePath, targetAlbumPath, mode } = parseResult.data;

    if (
      hasNullByte(sourcePath) ||
      hasNullByte(targetAlbumPath) ||
      path.isAbsolute(targetAlbumPath) ||
      path.normalize(targetAlbumPath).startsWith('..')
    ) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid import path' },
      });
    }

    let resolvedSource = sourcePath;
    if (!path.isAbsolute(resolvedSource)) {
      resolvedSource = path.resolve(config.DATA_DIR, resolvedSource);
    }

    if (!isWithinDataDir(resolvedSource)) {
      return reply.status(400).send({
        success: false,
        error: {
          code: 'SOURCE_PATH_INVALID',
          message: 'Source path must be inside DATA_DIR',
        },
      });
    }

    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) {
      return reply.status(404).send({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'User not found' },
      });
    }

    let stat: Stats;
    try {
      stat = await fs.stat(resolvedSource);
    } catch {
      return reply.status(404).send({
        success: false,
        error: { code: 'SOURCE_NOT_FOUND', message: 'Source path not found' },
      });
    }

    const imported = stat.isDirectory()
      ? await importDirectory(resolvedSource, user, targetAlbumPath, mode)
      : [await importFile(resolvedSource, user, targetAlbumPath, mode)].filter(
          (item): item is { assetId: string; relativePath: string } => item !== null
        );

    for (const item of imported) {
      const [asset] = await db
        .select()
        .from(assets)
        .where(eq(assets.id, item.assetId))
        .limit(1);
      if (!asset) continue;

      await dispatchAssetProcessingJobs(asset, user.username);
    }

    return reply.send({ success: true, data: { imported: imported.length } });
  });

  fastify.get('/queue/keyframes', { onRequest: [requireAdmin] }, async (_request, reply) => {
    try {
      const counts = await keyframeQueue.getJobCounts(
        'waiting',
        'active',
        'completed',
        'failed',
        'paused',
        'delayed'
      );
      const paused = await keyframeQueue.isPaused();
      const jobs = await keyframeQueue.getJobs(
        ['waiting', 'active', 'completed', 'failed'],
        0,
        100
      );
      const items = await Promise.all(
        jobs.map(async (job) => ({
          id: String(job.id),
          filename: path.basename(job.data.relativePath),
          status: await job.getState(),
          progress: job.progress as number,
          failedReason: job.failedReason,
        }))
      );

      return reply.send({
        success: true,
        data: {
          counts,
          paused,
          jobs: items,
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Keyframe queue unavailable';
      return reply.status(503).send({
        success: false,
        error: { code: 'QUEUE_UNAVAILABLE', message },
      });
    }
  });

  fastify.post('/queue/keyframes/pause', { onRequest: [requireAdmin] }, async (_request, reply) => {
    await keyframeQueue.pause();
    return reply.send({ success: true, data: { paused: true } });
  });

  fastify.post('/queue/keyframes/resume', { onRequest: [requireAdmin] }, async (_request, reply) => {
    await keyframeQueue.resume();
    return reply.send({ success: true, data: { paused: false } });
  });

  fastify.post('/queue/keyframes/:jobId/retry', { onRequest: [requireAdmin] }, async (request, reply) => {
    const { jobId } = request.params as { jobId: string };
    const job = await keyframeQueue.getJob(jobId);
    if (!job) {
      return reply.status(404).send({
        success: false,
        error: { code: 'JOB_NOT_FOUND', message: 'Keyframe job not found' },
      });
    }
    await job.retry();
    return reply.send({ success: true, data: { retried: true } });
  });

  fastify.post('/keyframes/generate-for-user', { onRequest: [requireAdmin] }, async (request, reply) => {
    const parseResult = generateForUserBodySchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid request body' },
      });
    }

    const { userId } = parseResult.data;
    if (userId) {
      const [user] = await db
        .select({ id: users.id, username: users.username })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      if (!user) {
        return reply.status(404).send({
          success: false,
          error: { code: 'USER_NOT_FOUND', message: 'User not found' },
        });
      }
    }

    const { enqueued, scannedUsers } = await enqueueKeyframeJobsForVideos({ userId });
    return reply.send({
      success: true,
      data: { enqueued, scannedUsers, userId: userId ?? null },
    });
  });

  fastify.post('/keyframes/rescan', { onRequest: [requireAdmin] }, async (request, reply) => {
    const parseResult = rescanKeyframesBodySchema.safeParse(request.body ?? {});
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid request body' },
      });
    }

    const { userId } = parseResult.data;
    if (userId) {
      const [user] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      if (!user) {
        return reply.status(404).send({
          success: false,
          error: { code: 'USER_NOT_FOUND', message: 'User not found' },
        });
      }
    }

    const { enqueued, scannedUsers } = await enqueueKeyframeJobsForVideos({ userId });
    return reply.send({
      success: true,
      data: { enqueued, scannedUsers, userId: userId ?? null },
    });
  });
};

export default adminRoutes;
