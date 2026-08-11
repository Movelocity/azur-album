import fs from 'fs/promises';
import path from 'path';
import { createReadStream } from 'fs';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { eq, and } from 'drizzle-orm';
import { requireAuth } from '@/middleware/auth.js';
import { config } from '@/config.js';
import { db, assets, albums, users } from '@/db/index.js';
import {
  listAssets,
  getAssetWithTags,
  deleteAsset,
  moveAsset,
  thumbnailCachePath,
  enqueueThumbnailJob,
  ensureVideoPlaceholder,
  isImage,
  isVideo,
} from '@/services/asset-service.js';
import { buildAlbumPath, getAlbumAccess } from '@/services/album-service.js';
import { updateAssetTags } from '@/services/tag-service.js';
import { validateUuidParams } from '@/utils/validate-params.js';

async function canAccessAsset(
  userId: string,
  asset: typeof assets.$inferSelect,
  minRole: 'readonly' | 'editor' = 'readonly'
): Promise<boolean> {
  if (asset.ownerId === userId) {
    return true;
  }
  const role = await getAlbumAccess(userId, asset.albumId);
  if (!role || role === 'owner') {
    return role === 'owner';
  }
  if (minRole === 'editor' && role === 'readonly') {
    return false;
  }
  return true;
}

const querySchema = z.object({
  album: z.string().uuid().optional(),
  tags: z.string().optional(),
  type: z.enum(['image', 'video']).optional(),
  dateFrom: z.string().datetime().optional(),
  dateTo: z.string().datetime().optional(),
  q: z.string().max(255).optional(),
  sort: z.enum(['newest', 'oldest', 'name', 'size']).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

const moveBodySchema = z.object({
  albumId: z.string().uuid(),
});

const assetTagsBodySchema = z.object({
  add: z.array(z.string().uuid()).optional(),
  remove: z.array(z.string().uuid()).optional(),
});

interface ByteRange {
  start: number;
  end: number;
}

function parseByteRange(rangeHeader: string, fileSize: number): ByteRange | null {
  if (!rangeHeader.startsWith('bytes=')) {
    return null;
  }

  const ranges = rangeHeader.slice(6).split(',').map((r) => r.trim());
  // Only single-range requests are supported; video players typically request one range at a time.
  if (ranges.length !== 1) {
    return null;
  }

  const range = ranges[0];
  const dashIndex = range.indexOf('-');
  if (dashIndex === -1) {
    return null;
  }

  const startStr = range.slice(0, dashIndex);
  const endStr = range.slice(dashIndex + 1);

  let start: number;
  let end: number;

  if (startStr === '') {
    // Suffix range: "-N" means the last N bytes.
    const suffix = parseInt(endStr, 10);
    if (Number.isNaN(suffix) || suffix <= 0) {
      return null;
    }
    start = Math.max(0, fileSize - suffix);
    end = fileSize - 1;
  } else {
    start = parseInt(startStr, 10);
    if (Number.isNaN(start) || start < 0 || start >= fileSize) {
      return null;
    }

    if (endStr === '') {
      // Range: "start-" means from start to end of file.
      end = fileSize - 1;
    } else {
      end = parseInt(endStr, 10);
      if (Number.isNaN(end) || end < 0 || end >= fileSize || start > end) {
        return null;
      }
    }
  }

  return { start, end };
}

const assetRoutes: FastifyPluginAsync = async (fastify): Promise<void> => {
  fastify.addHook('onRequest', validateUuidParams);
  fastify.addHook('onRequest', requireAuth);

  fastify.get('/', async (request, reply) => {
    const parseResult = querySchema.safeParse(request.query);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid query parameters' },
      });
    }

    const q = parseResult.data;
    const tags = q.tags
      ? q.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : undefined;

    const result = await listAssets(request.user!.id, {
      album: q.album,
      tags,
      type: q.type,
      dateFrom: q.dateFrom,
      dateTo: q.dateTo,
      q: q.q,
      sort: q.sort,
      page: q.page,
      limit: q.limit,
    });

    return reply.send({ success: true, data: result });
  });

  fastify.get('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const asset = await getAssetWithTags(request.user!.id, id);
    if (!asset) {
      return reply.status(404).send({
        success: false,
        error: { code: 'ASSET_NOT_FOUND', message: 'Asset not found' },
      });
    }
    return reply.send({ success: true, data: asset });
  });

  fastify.delete('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const result = await deleteAsset(request.user!.id, id);
    if (!result) {
      return reply.status(404).send({
        success: false,
        error: { code: 'ASSET_NOT_FOUND', message: 'Asset not found' },
      });
    }
    return reply.send({ success: true, data: result });
  });

  fastify.post('/:id/move', async (request, reply) => {
    const { id } = request.params as { id: string };
    const parseResult = moveBodySchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid move data' },
      });
    }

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

    const [targetAlbum] = await db
      .select()
      .from(albums)
      .where(and(eq(albums.id, parseResult.data.albumId), eq(albums.ownerId, ownerId)))
      .limit(1);
    if (!targetAlbum) {
      return reply.status(404).send({
        success: false,
        error: { code: 'ALBUM_NOT_FOUND', message: 'Target album not found' },
      });
    }

    try {
      const updated = await moveAsset(asset, targetAlbum);
      return reply.send({ success: true, data: updated });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Move failed';
      return reply.status(409).send({
        success: false,
        error: { code: 'MOVE_FAILED', message },
      });
    }
  });

  fastify.post('/:id/tags', async (request, reply) => {
    const { id } = request.params as { id: string };
    const parseResult = assetTagsBodySchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid tag data' },
      });
    }

    const asset = await updateAssetTags(request.user!.id, id, parseResult.data);
    if (!asset) {
      return reply.status(404).send({
        success: false,
        error: { code: 'ASSET_NOT_FOUND', message: 'Asset not found' },
      });
    }
    return reply.send({ success: true, data: asset });
  });

  fastify.get('/:id/download', async (request, reply) => {
    const { id } = request.params as { id: string };
    const userId = request.user!.id;

    const [asset] = await db.select().from(assets).where(eq(assets.id, id)).limit(1);
    if (!asset || !(await canAccessAsset(userId, asset, 'readonly'))) {
      return reply.status(404).send({
        success: false,
        error: { code: 'ASSET_NOT_FOUND', message: 'Asset not found' },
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
        error: { code: 'USER_NOT_FOUND', message: 'User not found' },
      });
    }

    const filePath = buildAlbumPath(owner, asset.relativePath);
    let stats;
    try {
      stats = await fs.stat(filePath);
    } catch {
      return reply.status(404).send({
        success: false,
        error: { code: 'FILE_NOT_FOUND', message: 'Original file not found' },
      });
    }

    const fileSize = stats.size;
    const rangeHeader = request.headers.range;

    reply.header('Accept-Ranges', 'bytes');

    if (!rangeHeader) {
      // inline so mobile Image / video players can preview originals (attachment breaks some clients)
      reply.header(
        'Content-Disposition',
        `inline; filename="${encodeURIComponent(asset.filename)}"`
      );
      reply.type(asset.mimeType);
      return reply.send(createReadStream(filePath));
    }

    const parsedRange = parseByteRange(rangeHeader, fileSize);
    if (!parsedRange) {
      reply.header('Content-Range', `bytes */${fileSize}`);
      return reply.status(416).send({
        success: false,
        error: { code: 'RANGE_NOT_SATISFIABLE', message: 'Range not satisfiable' },
      });
    }

    const { start, end } = parsedRange;
    const chunkSize = end - start + 1;

    reply.status(206);
    reply.header('Content-Range', `bytes ${start}-${end}/${fileSize}`);
    reply.header('Content-Length', String(chunkSize));
    reply.header(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(asset.filename)}"`
    );
    reply.type(asset.mimeType);
    return reply.send(createReadStream(filePath, { start, end }));
  });

  fastify.get('/:id/thumbnail', async (request, reply) => {
    const { id } = request.params as { id: string };
    const userId = request.user!.id;
    const sizeParam = (request.query as { size?: string } | undefined)?.size;
    const size: '320' | '640' = sizeParam === '640' ? '640' : '320';

    const [asset] = await db.select().from(assets).where(eq(assets.id, id)).limit(1);
    if (!asset || !(await canAccessAsset(userId, asset, 'readonly'))) {
      return reply.status(404).send({
        success: false,
        error: { code: 'ASSET_NOT_FOUND', message: 'Asset not found' },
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
        error: { code: 'USER_NOT_FOUND', message: 'User not found' },
      });
    }

    const etag = `${asset.checksum}-${size}`;
    const ifNoneMatch = request.headers['if-none-match'];
    if (ifNoneMatch === etag) {
      return reply.status(304).send();
    }

    const preferredPath = thumbnailCachePath(asset.ownerId, asset.id, size);
    const fallbackPath =
      size === '640' ? thumbnailCachePath(asset.ownerId, asset.id, '320') : null;

    try {
      await fs.access(preferredPath);
      const stream = createReadStream(preferredPath);
      reply.header('Cache-Control', 'public, max-age=604800, immutable');
      reply.header('ETag', etag);
      reply.type('image/webp');
      return reply.send(stream);
    } catch {
      // Prefer exact size; for 640 previews fall back to 320 if already warm.
      if (fallbackPath) {
        try {
          await fs.access(fallbackPath);
          const stream = createReadStream(fallbackPath);
          reply.header('Cache-Control', 'public, max-age=300');
          reply.header('X-Thumbnail-Status', 'fallback-320');
          reply.type('image/webp');
          return reply.send(stream);
        } catch {
          // continue to enqueue
        }
      }

      // Cache miss: enqueue generation and return a short-lived placeholder.
      // Never run sharp/ffmpeg on the API request path.
      if (!isImage(asset.mimeType) && !isVideo(asset.mimeType)) {
        return reply.status(404).send({
          success: false,
          error: {
            code: 'THUMBNAIL_NOT_FOUND',
            message: 'Thumbnail not available for this asset type',
          },
        });
      }

      const originalPath = buildAlbumPath(owner, asset.relativePath);
      try {
        await fs.access(originalPath);
      } catch {
        return reply.status(404).send({
          success: false,
          error: { code: 'FILE_NOT_FOUND', message: 'Original file not found' },
        });
      }

      await enqueueThumbnailJob(asset, owner.username);

      // Shared pending placeholder — never write into the real thumb cache path,
      // or a later cache hit would pin the placeholder until the file is replaced.
      const pendingPlaceholderPath = path.join(
        config.DATA_DIR,
        'cache',
        'thumbnails',
        '_pending.webp'
      );
      const placeholderPath = await ensureVideoPlaceholder(pendingPlaceholderPath);
      const stream = createReadStream(placeholderPath);
      reply.header('Cache-Control', 'public, max-age=5');
      reply.header('X-Thumbnail-Status', 'pending');
      reply.type('image/webp');
      return reply.send(stream);
    }
  });
};

export default assetRoutes;
