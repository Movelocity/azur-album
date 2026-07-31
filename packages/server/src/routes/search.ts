import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { requireAuth } from '@/middleware/auth.js';
import { listAssets } from '@/services/asset-service.js';

function isDateString(value: string): boolean {
  // Allow YYYY-MM-DD or any ISO 8601 datetime accepted by Date.
  const date = new Date(value);
  return !Number.isNaN(date.getTime());
}

const searchQuerySchema = z.object({
  q: z.string().max(255).optional(),
  type: z.enum(['image', 'video']).optional(),
  tagIds: z.string().optional(),
  dateFrom: z
    .string()
    .refine(isDateString, { message: 'Invalid dateFrom' })
    .optional(),
  dateTo: z
    .string()
    .refine(isDateString, { message: 'Invalid dateTo' })
    .optional(),
  sort: z.enum(['newest', 'oldest', 'name', 'size']).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

const searchRoutes: FastifyPluginAsync = async (fastify): Promise<void> => {
  fastify.addHook('onRequest', requireAuth);

  fastify.get('/', async (request, reply) => {
    const parseResult = searchQuerySchema.safeParse(request.query);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid query parameters' },
      });
    }

    const q = parseResult.data;
    const tags = q.tagIds
      ? q.tagIds
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : undefined;

    const result = await listAssets(request.user!.id, {
      tags,
      type: q.type,
      dateFrom: q.dateFrom,
      dateTo: q.dateTo,
      q: q.q,
      caseInsensitive: true,
      sort: q.sort,
      page: q.page,
      limit: q.limit,
    });

    return reply.send({ success: true, data: result });
  });
};

export default searchRoutes;
