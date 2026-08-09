import path from 'node:path';
import fs from 'node:fs/promises';
import { createReadStream } from 'fs';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { eq, and } from 'drizzle-orm';
import { requireAuth } from '@/middleware/auth.js';
import { db, albums, assets, users, albumShares } from '@/db/index.js';
import { thumbnailCachePath, ensureVideoPlaceholder, albumCoverCachePath, enqueueThumbnailJob } from '@/services/asset-service.js';
import { config } from '@/config.js';
import { validateUuidParams } from '@/utils/validate-params.js';
import {
  createAlbum,
  listAlbumTree,
  getAlbum,
  getAlbumCoverSource,
  updateAlbum,
  deleteAlbum,
  listAlbumAssets,
  PathValidationError,
  AlbumNotFoundError,
  DuplicateAlbumError,
} from '@/services/album-service.js';
import { createAlbumZipStream } from '@/services/album-download-service.js';

const createAlbumBodySchema = z.object({
  name: z.string().min(1).max(255),
  parentId: z.string().uuid().optional(),
});

const updateAlbumBodySchema = z.object({
  name: z.string().min(1).max(255).optional(),
  parentId: z.string().uuid().nullable().optional(),
  coverAssetId: z.string().uuid().nullable().optional(),
  coverTemplateId: z.string().uuid().nullable().optional(),
  coverAssetIds: z.array(z.string().uuid()).nullable().optional(),
});

const errorResponseSchema = {
  type: 'object',
  properties: {
    success: { type: 'boolean', enum: [false] },
    error: {
      type: 'object',
      properties: {
        code: { type: 'string' },
        message: { type: 'string' },
      },
    },
  },
};

const albumSchema = {
  type: 'object',
  properties: {
    id: { type: 'string', format: 'uuid' },
    ownerId: { type: 'string', format: 'uuid' },
    parentId: { type: 'string', format: 'uuid', nullable: true },
    name: { type: 'string' },
    relativePath: { type: 'string' },
    coverAssetId: { type: 'string', format: 'uuid', nullable: true },
    coverTemplateId: { type: 'string', format: 'uuid', nullable: true },
    coverAssetIds: {
      type: 'array',
      nullable: true,
      items: { type: 'string', format: 'uuid' },
    },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
};

const albumNodeSchema = {
  type: 'object',
  properties: {
    ...albumSchema.properties,
    children: {
      type: 'array',
      items: { $ref: 'AlbumNode#' },
    },
    coverAsset: {
      type: 'object',
      nullable: true,
      properties: {
        id: { type: 'string', format: 'uuid' },
        filename: { type: 'string' },
      },
    },
    coverUrl: { type: 'string', nullable: true },
    assetCount: { type: 'integer' },
    assetTagSets: {
      type: 'array',
      items: {
        type: 'array',
        items: { type: 'string', format: 'uuid' },
      },
    },
  },
};

const tagInfoSchema = {
  type: 'object',
  properties: {
    id: { type: 'string', format: 'uuid' },
    name: { type: 'string' },
    color: { type: 'string', nullable: true },
  },
};

const assetSchema = {
  type: 'object',
  properties: {
    id: { type: 'string', format: 'uuid' },
    ownerId: { type: 'string', format: 'uuid' },
    albumId: { type: 'string', format: 'uuid' },
    filename: { type: 'string' },
    relativePath: { type: 'string' },
    fileSize: { type: 'integer' },
    mimeType: { type: 'string' },
    checksum: { type: 'string' },
    fileMtime: { type: 'string', format: 'date-time' },
    metadata: { type: 'object' },
    status: { type: 'string', enum: ['pending', 'indexed', 'ready', 'error', 'orphaned'] },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
    tags: {
      type: 'array',
      items: tagInfoSchema,
    },
  },
};

const shareBodySchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(['readonly', 'editor']),
});

async function requireAlbumOwner(
  userId: string,
  albumId: string
): Promise<{ id: string } | null> {
  const [album] = await db
    .select({ id: albums.id })
    .from(albums)
    .where(and(eq(albums.id, albumId), eq(albums.ownerId, userId)))
    .limit(1);
  return album ?? null;
}

const albumRoutes: FastifyPluginAsync = async (fastify): Promise<void> => {
  fastify.addHook('onRequest', validateUuidParams);
  fastify.addHook('onRequest', requireAuth);

  fastify.addSchema({
    $id: 'AlbumNode',
    ...albumNodeSchema,
  });

  fastify.get('/', {
    schema: {
      tags: ['Albums'],
      description: 'List all albums owned by the current user as a nested tree.',
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'array',
              items: { $ref: 'AlbumNode#' },
            },
          },
        },
        401: errorResponseSchema,
      },
    },
  }, async (request, reply) => {
    const ownerId = request.user!.id;
    const tree = await listAlbumTree(ownerId);
    return reply.send({ success: true, data: tree });
  });

  fastify.post('/', {
    schema: {
      tags: ['Albums'],
      description: 'Create a new album under the current user.',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        required: ['name'],
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 255 },
          parentId: { type: 'string', format: 'uuid' },
        },
      },
      response: {
        201: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: albumSchema,
          },
        },
        400: errorResponseSchema,
        401: errorResponseSchema,
        404: errorResponseSchema,
        409: errorResponseSchema,
      },
    },
  }, async (request, reply) => {
    const parseResult = createAlbumBodySchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid album data' },
      });
    }

    try {
      const album = await createAlbum({
        ownerId: request.user!.id,
        ...parseResult.data,
      });
      return reply.status(201).send({ success: true, data: album });
    } catch (err) {
      if (err instanceof PathValidationError) {
        return reply.status(400).send({
          success: false,
          error: { code: 'INVALID_INPUT', message: err.message },
        });
      }
      if (err instanceof AlbumNotFoundError) {
        return reply.status(404).send({
          success: false,
          error: { code: 'ALBUM_NOT_FOUND', message: err.message },
        });
      }
      if (err instanceof DuplicateAlbumError) {
        return reply.status(409).send({
          success: false,
          error: { code: 'ALBUM_EXISTS', message: err.message },
        });
      }
      // Propagate unexpected errors to the global error handler.
      throw err;
    }
  });

  fastify.get('/:id', {
    schema: {
      tags: ['Albums'],
      description: 'Get a single album by ID.',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['id'],
        properties: {
          id: { type: 'string', format: 'uuid' },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: { $ref: 'AlbumNode#' },
          },
        },
        401: errorResponseSchema,
        404: errorResponseSchema,
      },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const album = await getAlbum(request.user!.id, id);
    if (!album) {
      return reply.status(404).send({
        success: false,
        error: { code: 'ALBUM_NOT_FOUND', message: 'Album not found' },
      });
    }
    return reply.send({ success: true, data: album });
  });

  fastify.get('/:id/cover', {
    schema: {
      tags: ['Albums'],
      description: 'Serve the album cover image.',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['id'],
        properties: {
          id: { type: 'string', format: 'uuid' },
        },
      },
      response: {
        200: { type: 'string', format: 'binary' },
        304: { type: 'string', format: 'binary' },
        401: errorResponseSchema,
        404: errorResponseSchema,
      },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const userId = request.user!.id;

    const album = await getAlbumCoverSource(userId, id);
    if (!album) {
      return reply.status(404).send({
        success: false,
        error: { code: 'ALBUM_NOT_FOUND', message: 'Album not found' },
      });
    }

    let thumbPath: string | null = null;
    let etag: string | null = null;

    // Template collage takes priority when the album uses a multi-image cover.
    if (album.coverTemplateId) {
      const collagePath = albumCoverCachePath(album.id);
      try {
        await fs.access(collagePath);
        thumbPath = collagePath;
        const ids = album.coverAssetIds ?? [];
        etag = `tpl-${album.coverTemplateId}-${ids.join(',')}`;
      } catch {
        // Fall through to single-asset / placeholder.
      }
    }

    if (!thumbPath && album.coverAssetId) {
      const [asset] = await db.select().from(assets).where(eq(assets.id, album.coverAssetId)).limit(1);
      if (asset) {
        thumbPath = thumbnailCachePath(asset.ownerId, asset.id, '320');
        etag = `${asset.checksum}-320`;
      }
    }

    const placeholderPath = path.join(
      config.DATA_DIR,
      'cache',
      'thumbnails',
      `${album.id}_cover_placeholder.webp`
    );

    if (thumbPath) {
      try {
        await fs.access(thumbPath);
      } catch {
        // Cover thumb missing: enqueue generation, then fall through to placeholder.
        if (album.coverAssetId) {
          const [asset] = await db.select().from(assets).where(eq(assets.id, album.coverAssetId)).limit(1);
          const [owner] = asset
            ? await db.select({ username: users.username }).from(users).where(eq(users.id, asset.ownerId)).limit(1)
            : [];
          if (asset && owner) {
            await enqueueThumbnailJob(asset, owner.username);
          }
        }
        thumbPath = null;
      }
    }

    if (!thumbPath) {
      // Return a placeholder image instead of 500 when no cover thumbnail exists.
      const resolved = await ensureVideoPlaceholder(placeholderPath);
      reply.header('Cache-Control', 'public, max-age=60');
      reply.header('X-Cover-Status', 'pending');
      reply.type('image/webp');
      return reply.send(createReadStream(resolved));
    }

    if (etag) {
      const ifNoneMatch = request.headers['if-none-match'];
      if (ifNoneMatch === etag) {
        return reply.status(304).send();
      }
      reply.header('ETag', etag);
    }

    reply.header('Cache-Control', 'public, max-age=604800, immutable');
    reply.type('image/webp');
    return reply.send(createReadStream(thumbPath));
  });

  fastify.patch('/:id', {
    schema: {
      tags: ['Albums'],
      description: 'Rename, move, or set the cover asset of an album.',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['id'],
        properties: {
          id: { type: 'string', format: 'uuid' },
        },
      },
      body: {
        type: 'object',
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 255 },
          parentId: { type: 'string', format: 'uuid', nullable: true },
          coverAssetId: { type: 'string', format: 'uuid', nullable: true },
          coverTemplateId: { type: 'string', format: 'uuid', nullable: true },
          coverAssetIds: {
            type: 'array',
            nullable: true,
            items: { type: 'string', format: 'uuid' },
          },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: { $ref: 'AlbumNode#' },
          },
        },
        400: errorResponseSchema,
        401: errorResponseSchema,
        404: errorResponseSchema,
        409: errorResponseSchema,
      },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parseResult = updateAlbumBodySchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid album data' },
      });
    }

    try {
      const album = await updateAlbum(request.user!.id, id, parseResult.data);
      if (!album) {
        return reply.status(404).send({
          success: false,
          error: { code: 'ALBUM_NOT_FOUND', message: 'Album not found' },
        });
      }
      return reply.send({ success: true, data: album });
    } catch (err) {
      if (err instanceof PathValidationError) {
        return reply.status(400).send({
          success: false,
          error: { code: 'INVALID_INPUT', message: err.message },
        });
      }
      if (err instanceof AlbumNotFoundError) {
        return reply.status(404).send({
          success: false,
          error: { code: 'ALBUM_NOT_FOUND', message: err.message },
        });
      }
      if (err instanceof DuplicateAlbumError) {
        return reply.status(409).send({
          success: false,
          error: { code: 'ALBUM_EXISTS', message: err.message },
        });
      }
      if (err instanceof Error && (
        err.message.includes('Cover') ||
        err.message.includes('Template') ||
        err.message.includes('cover') ||
        err.message.includes('Cannot set both')
      )) {
        return reply.status(400).send({
          success: false,
          error: { code: 'INVALID_INPUT', message: err.message },
        });
      }
      // Propagate unexpected errors to the global error handler.
      throw err;
    }
  });

  fastify.delete('/:id', {
    schema: {
      tags: ['Albums'],
      description: 'Delete an album and all of its contents.',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['id'],
        properties: {
          id: { type: 'string', format: 'uuid' },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
              properties: {
                id: { type: 'string', format: 'uuid' },
              },
            },
          },
        },
        401: errorResponseSchema,
        404: errorResponseSchema,
      },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const result = await deleteAlbum(request.user!.id, id);
    if (!result) {
      return reply.status(404).send({
        success: false,
        error: { code: 'ALBUM_NOT_FOUND', message: 'Album not found' },
      });
    }
    return reply.send({ success: true, data: result });
  });

  fastify.get('/:id/assets', {
    schema: {
      tags: ['Albums'],
      description: 'List assets contained in an album.',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['id'],
        properties: {
          id: { type: 'string', format: 'uuid' },
        },
      },
      querystring: {
        type: 'object',
        properties: {
          tags: { type: 'string', enum: ['true', 'false'] },
          stats: { type: 'string', enum: ['true', 'false'] },
          type: { type: 'string', enum: ['image', 'video'] },
          q: { type: 'string' },
          tagIds: { type: 'string' },
          sort: { type: 'string', enum: ['newest', 'oldest', 'name', 'size'] },
          page: { type: 'string' },
          limit: { type: 'string' },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
              properties: {
                items: {
                  type: 'array',
                  items: assetSchema,
                },
                total: { type: 'integer' },
                page: { type: 'integer' },
                limit: { type: 'integer' },
                stats: {
                  type: 'object',
                  nullable: true,
                  properties: {
                    imageCount: { type: 'integer' },
                    videoCount: { type: 'integer' },
                    totalSize: { type: 'integer' },
                  },
                },
              },
            },
          },
        },
        400: errorResponseSchema,
        401: errorResponseSchema,
      },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const query = request.query as Record<string, string | undefined>;
    const includeTags = query.tags === 'true';
    const includeStats = query.stats === 'true';
    const page = query.page ? Number(query.page) : 1;
    const limit = query.limit ? Number(query.limit) : 48;
    if (!Number.isFinite(page) || page < 1 || !Number.isFinite(limit) || limit < 1) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid page or limit' },
      });
    }

    const tagIds = query.tagIds
      ? query.tagIds.split(',').map((t) => t.trim()).filter(Boolean)
      : undefined;

    const result = await listAlbumAssets(request.user!.id, id, {
      includeTags,
      includeStats,
      type: query.type === 'image' || query.type === 'video' ? query.type : undefined,
      q: query.q?.trim() || undefined,
      tags: tagIds,
      sort:
        query.sort === 'oldest' ||
        query.sort === 'name' ||
        query.sort === 'size' ||
        query.sort === 'newest'
          ? query.sort
          : 'newest',
      page,
      limit,
    });
    return reply.send({ success: true, data: result });
  });

  fastify.post('/:id/download', {
    schema: {
      tags: ['Albums'],
      description: 'Download all assets in an album as a ZIP archive.',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['id'],
        properties: {
          id: { type: 'string', format: 'uuid' },
        },
      },
      response: {
        200: { type: 'string', format: 'binary' },
        401: errorResponseSchema,
        404: errorResponseSchema,
      },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const { filename, stream } = await createAlbumZipStream(request.user!.id, id);
      return reply
        .header('Content-Disposition', `attachment; filename="${filename}"`)
        .type('application/zip')
        .send(stream);
    } catch (err) {
      if (err instanceof AlbumNotFoundError) {
        return reply.status(404).send({
          success: false,
          error: { code: 'ALBUM_NOT_FOUND', message: 'Album not found' },
        });
      }
      throw err;
    }
  });

  // Album sharing endpoints
  fastify.get('/:id/shares', async (request, reply) => {
    const { id } = request.params as { id: string };
    const userId = request.user!.id;

    if (!(await requireAlbumOwner(userId, id))) {
      return reply.status(403).send({
        success: false,
        error: { code: 'FORBIDDEN', message: 'Only album owner can manage shares' },
      });
    }

    const shares = await db
      .select({
        userId: albumShares.userId,
        role: albumShares.role,
        createdAt: albumShares.createdAt,
        username: users.username,
      })
      .from(albumShares)
      .innerJoin(users, eq(albumShares.userId, users.id))
      .where(eq(albumShares.albumId, id));

    return reply.send({ success: true, data: shares });
  });

  fastify.post('/:id/shares', async (request, reply) => {
    const { id } = request.params as { id: string };
    const userId = request.user!.id;

    if (!(await requireAlbumOwner(userId, id))) {
      return reply.status(403).send({
        success: false,
        error: { code: 'FORBIDDEN', message: 'Only album owner can manage shares' },
      });
    }

    const parseResult = shareBodySchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid share data' },
      });
    }

    const { userId: targetUserId, role } = parseResult.data;
    if (targetUserId === userId) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Cannot share with yourself' },
      });
    }

    const [targetUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1);
    if (!targetUser) {
      return reply.status(404).send({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'User not found' },
      });
    }

    const [share] = await db
      .insert(albumShares)
      .values({ albumId: id, userId: targetUserId, role })
      .onConflictDoUpdate({
        target: [albumShares.albumId, albumShares.userId],
        set: { role },
      })
      .returning();

    return reply.status(201).send({ success: true, data: share });
  });

  fastify.delete('/:id/shares/:userId', async (request, reply) => {
    const { id, userId: targetUserId } = request.params as { id: string; userId: string };
    const currentUserId = request.user!.id;

    if (!(await requireAlbumOwner(currentUserId, id))) {
      return reply.status(403).send({
        success: false,
        error: { code: 'FORBIDDEN', message: 'Only album owner can manage shares' },
      });
    }

    const [deleted] = await db
      .delete(albumShares)
      .where(and(eq(albumShares.albumId, id), eq(albumShares.userId, targetUserId)))
      .returning();

    if (!deleted) {
      return reply.status(404).send({
        success: false,
        error: { code: 'SHARE_NOT_FOUND', message: 'Share not found' },
      });
    }

    return reply.send({ success: true, data: { albumId: id, userId: targetUserId } });
  });
};

export default albumRoutes;
