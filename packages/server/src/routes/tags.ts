import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { requireAuth } from '@/middleware/auth.js';
import {
  listTags,
  listTagsWithCounts,
  createTag,
  updateTag,
  deleteTag,
} from '@/services/tag-service.js';
import { validateUuidParams } from '@/utils/validate-params.js';

const listTagsQuerySchema = z.object({
  counts: z.enum(['true', 'false']).optional(),
});

const createTagBodySchema = z.object({
  name: z.string().min(1).max(127),
  color: z.string().max(7).regex(/^#[0-9A-Fa-f]{6}$/).optional(),
});

const updateTagBodySchema = z.object({
  name: z.string().min(1).max(127).optional(),
  color: z.string().max(7).regex(/^#[0-9A-Fa-f]{6}$/).nullable().optional(),
});

const tagRoutes: FastifyPluginAsync = async (fastify): Promise<void> => {
  fastify.addHook('onRequest', validateUuidParams);
  fastify.addHook('onRequest', requireAuth);

  fastify.get('/', async (request, reply) => {
    const parseResult = listTagsQuerySchema.safeParse(request.query);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid query parameters' },
      });
    }

    const withCounts = parseResult.data.counts === 'true';
    const rows = withCounts
      ? await listTagsWithCounts(request.user!.id)
      : await listTags(request.user!.id);
    return reply.send({ success: true, data: rows });
  });

  fastify.post('/', async (request, reply) => {
    const parseResult = createTagBodySchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid tag data' },
      });
    }

    try {
      const tag = await createTag(request.user!.id, parseResult.data);
      return reply.status(201).send({ success: true, data: tag });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Create tag failed';
      return reply.status(409).send({
        success: false,
        error: { code: 'TAG_EXISTS', message },
      });
    }
  });

  fastify.patch('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const parseResult = updateTagBodySchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid tag data' },
      });
    }

    try {
      const tag = await updateTag(request.user!.id, id, parseResult.data);
      if (!tag) {
        return reply.status(404).send({
          success: false,
          error: { code: 'TAG_NOT_FOUND', message: 'Tag not found' },
        });
      }
      return reply.send({ success: true, data: tag });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Update tag failed';
      return reply.status(409).send({
        success: false,
        error: { code: 'TAG_EXISTS', message },
      });
    }
  });

  fastify.delete('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const result = await deleteTag(request.user!.id, id);
    if (!result) {
      return reply.status(404).send({
        success: false,
        error: { code: 'TAG_NOT_FOUND', message: 'Tag not found' },
      });
    }
    return reply.send({ success: true, data: result });
  });
};

export default tagRoutes;
