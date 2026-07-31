import path from 'path';
import { mkdir } from 'fs/promises';
import type { FastifyPluginAsync } from 'fastify';
import argon2 from 'argon2';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, users } from '@/db/index.js';
import { requireAdmin } from '@/middleware/auth.js';
import { config } from '@/config.js';
import { validateUuidParams } from '@/utils/validate-params.js';
import {
  deleteUserById,
  UserServiceError,
} from '@/services/user-service.js';

const createUserBodySchema = z.object({
  username: z.string().min(1).max(255),
  password: z.string().min(1).max(255),
  email: z.string().email().optional(),
  role: z.enum(['admin', 'user']).default('user'),
  status: z.enum(['pending', 'active', 'disabled']).default('pending'),
});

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

  fastify.post('/', { onRequest: [requireAdmin] }, async (request, reply) => {
    const parseResult = createUserBodySchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid user data' },
      });
    }

    const { username, password, email, role, status } = parseResult.data;

    const existing = await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1);
    if (existing.length > 0) {
      return reply.status(409).send({
        success: false,
        error: { code: 'USERNAME_EXISTS', message: 'Username already exists' },
      });
    }

    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const rootPath = path.join(config.DATA_DIR, 'users', username);
    await mkdir(rootPath, { recursive: true });

    const [newUser] = await db
      .insert(users)
      .values({
        username,
        email: email ?? null,
        passwordHash,
        role,
        status,
        rootPath,
      })
      .returning(userPublicFields);

    return reply.status(201).send({ success: true, data: newUser });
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

  fastify.post('/:id/enable', { onRequest: [requireAdmin] }, async (request, reply) => {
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

  fastify.delete('/:id', { onRequest: [requireAdmin] }, async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const result = await deleteUserById(id, request.user!.id);
      return reply.send({ success: true, data: result });
    } catch (error) {
      if (error instanceof UserServiceError) {
        const statusCode = error.code === 'USER_NOT_FOUND' ? 404 : 400;
        return reply.status(statusCode).send({
          success: false,
          error: { code: error.code, message: error.message },
        });
      }
      throw error;
    }
  });

};

export default userRoutes;
