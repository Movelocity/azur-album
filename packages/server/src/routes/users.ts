import type { FastifyPluginAsync } from 'fastify';
import { eq } from 'drizzle-orm';
import { db, users } from '@/db/index.js';
import { requireAdmin } from '@/middleware/auth.js';
import { validateUuidParams } from '@/utils/validate-params.js';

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
  fastify.addHook('onRequest', validateUuidParams);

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

};

export default userRoutes;
