import type { FastifyPluginAsync } from 'fastify';
import { eq, count, sql } from 'drizzle-orm';
import { db, users, assets } from '@/db/index.js';
import { requireAdmin } from '@/middleware/auth.js';

const userPublicFields = {
  id: users.id,
  username: users.username,
  email: users.email,
  role: users.role,
  status: users.status,
  rootPath: users.rootPath,
  storageQuota: users.storageQuota,
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
};

const userRoutes: FastifyPluginAsync = async (fastify): Promise<void> => {
  fastify.get('/', { onRequest: [requireAdmin] }, async (_request, reply) => {
    const allUsers = await db.select(userPublicFields).from(users);
    return reply.send({ success: true, data: allUsers });
  });

  fastify.post('/:id/approve', { onRequest: [requireAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };

    const [updated] = await db
      .update(users)
      .set({ status: 'active' })
      .where(eq(users.id, id))
      .returning(userPublicFields);

    if (!updated) {
      return reply.status(404).send({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'User not found' },
      });
    }

    return reply.send({ success: true, data: updated });
  });

  fastify.post('/:id/disable', { onRequest: [requireAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };

    const [updated] = await db
      .update(users)
      .set({ status: 'disabled' })
      .where(eq(users.id, id))
      .returning(userPublicFields);

    if (!updated) {
      return reply.status(404).send({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'User not found' },
      });
    }

    return reply.send({ success: true, data: updated });
  });

  fastify.get('/:id/stats', { onRequest: [requireAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };

    const [stats] = await db
      .select({
        assetCount: count(),
        totalSize: sql<number>`coalesce(sum(${assets.fileSize}), 0)`.mapWith(Number),
      })
      .from(assets)
      .where(eq(assets.ownerId, id));

    return reply.send({
      success: true,
      data: {
        assetCount: stats?.assetCount ?? 0,
        totalSize: stats?.totalSize ?? 0,
      },
    });
  });
};

export default userRoutes;
