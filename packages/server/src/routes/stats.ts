import fs from 'fs/promises';
import type { FastifyPluginAsync } from 'fastify';
import { eq, sql, count } from 'drizzle-orm';
import { requireAdmin } from '@/middleware/auth.js';
import { config } from '@/config.js';
import { db, users, albums, assets } from '@/db/index.js';
import { validateUuidParams } from '@/utils/validate-params.js';

const statsRoutes: FastifyPluginAsync = async (fastify): Promise<void> => {
  fastify.addHook('onRequest', validateUuidParams);

  fastify.get('/stats/storage', { onRequest: [requireAdmin] }, async (_request, reply) => {
    const [{ totalSize, assetCount }] = await db
      .select({
        totalSize: sql<number>`coalesce(sum(${assets.fileSize}), 0)`.mapWith(Number),
        assetCount: count(),
      })
      .from(assets);

    const byUser = await db
      .select({
        userId: users.id,
        username: users.username,
        totalSize: sql<number>`coalesce(sum(${assets.fileSize}), 0)`.mapWith(Number),
        assetCount: count(),
      })
      .from(assets)
      .innerJoin(users, eq(assets.ownerId, users.id))
      .groupBy(users.id, users.username);

    const byAlbum = await db
      .select({
        albumId: albums.id,
        ownerId: albums.ownerId,
        relativePath: albums.relativePath,
        totalSize: sql<number>`coalesce(sum(${assets.fileSize}), 0)`.mapWith(Number),
        assetCount: count(),
      })
      .from(assets)
      .innerJoin(albums, eq(assets.albumId, albums.id))
      .groupBy(albums.id, albums.ownerId, albums.relativePath);

    let capacity = 0;
    let free = 0;
    try {
      const statfs = await fs.statfs(config.DATA_DIR);
      capacity = statfs.blocks * statfs.bsize;
      free = statfs.bfree * statfs.bsize;
    } catch {
      // Fallback to zeros if statfs is unavailable.
    }

    return reply.send({
      success: true,
      data: {
        totalCapacity: capacity,
        usedSpace: totalSize,
        freeSpace: free,
        assetCount,
        byUser,
        byAlbum,
      },
    });
  });

  fastify.get('/users/:id/stats', { onRequest: [requireAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };

    const [user] = await db
      .select({ id: users.id, username: users.username, storageQuota: users.storageQuota })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);

    if (!user) {
      return reply.status(404).send({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'User not found' },
      });
    }

    const [aggregate] = await db
      .select({
        totalSize: sql<number>`coalesce(sum(${assets.fileSize}), 0)`.mapWith(Number),
        assetCount: count(),
      })
      .from(assets)
      .where(eq(assets.ownerId, id));

    const byAlbum = await db
      .select({
        albumId: albums.id,
        relativePath: albums.relativePath,
        totalSize: sql<number>`coalesce(sum(${assets.fileSize}), 0)`.mapWith(Number),
        assetCount: count(),
      })
      .from(assets)
      .innerJoin(albums, eq(assets.albumId, albums.id))
      .where(eq(assets.ownerId, id))
      .groupBy(albums.id, albums.relativePath);

    return reply.send({
      success: true,
      data: {
        userId: user.id,
        username: user.username,
        storageQuota: user.storageQuota,
        totalSize: aggregate.totalSize,
        assetCount: aggregate.assetCount,
        byAlbum,
      },
    });
  });
};

export default statsRoutes;
