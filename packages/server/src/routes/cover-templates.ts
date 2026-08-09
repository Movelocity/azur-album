import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { requireAuth, requireAdmin } from '@/middleware/auth.js';
import { validateUuidParams } from '@/utils/validate-params.js';
import {
  CoverTemplateValidationError,
  createCoverTemplate,
  deleteCoverTemplate,
  getCoverTemplate,
  listCoverTemplates,
  updateCoverTemplate,
} from '@/services/cover-template-service.js';

const slotSchema = z.object({
  x: z.number().int().min(0),
  y: z.number().int().min(0),
  w: z.number().int().min(1),
  h: z.number().int().min(1),
});

const createBodySchema = z.object({
  name: z.string().min(1).max(64),
  gridSize: z.number().int().min(2).max(12).optional(),
  slots: z.array(slotSchema).min(1).max(12),
});

const updateBodySchema = z.object({
  name: z.string().min(1).max(64).optional(),
  gridSize: z.number().int().min(2).max(12).optional(),
  slots: z.array(slotSchema).min(1).max(12).optional(),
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

const templateSchema = {
  type: 'object',
  properties: {
    id: { type: 'string', format: 'uuid' },
    name: { type: 'string' },
    gridSize: { type: 'integer' },
    slots: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          x: { type: 'integer' },
          y: { type: 'integer' },
          w: { type: 'integer' },
          h: { type: 'integer' },
        },
      },
    },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
};

const coverTemplateRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook('preHandler', validateUuidParams);

  fastify.get('/', {
    onRequest: [requireAuth],
    schema: {
      tags: ['Cover Templates'],
      description: 'List cover templates available when setting an album cover.',
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: { type: 'array', items: templateSchema },
          },
        },
        401: errorResponseSchema,
      },
    },
  }, async (_request, reply) => {
    const rows = await listCoverTemplates();
    return reply.send({ success: true, data: rows });
  });

  fastify.get('/:id', {
    onRequest: [requireAuth],
    schema: {
      tags: ['Cover Templates'],
      description: 'Get a single cover template.',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['id'],
        properties: { id: { type: 'string', format: 'uuid' } },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: templateSchema,
          },
        },
        401: errorResponseSchema,
        404: errorResponseSchema,
      },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const row = await getCoverTemplate(id);
    if (!row) {
      return reply.status(404).send({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Cover template not found' },
      });
    }
    return reply.send({ success: true, data: row });
  });

  fastify.post('/', {
    onRequest: [requireAdmin],
    schema: {
      tags: ['Cover Templates'],
      description: 'Create a cover template (admin).',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        required: ['name', 'slots'],
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 64 },
          gridSize: { type: 'integer', minimum: 2, maximum: 12 },
          slots: {
            type: 'array',
            minItems: 1,
            maxItems: 12,
            items: {
              type: 'object',
              required: ['x', 'y', 'w', 'h'],
              properties: {
                x: { type: 'integer' },
                y: { type: 'integer' },
                w: { type: 'integer' },
                h: { type: 'integer' },
              },
            },
          },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: templateSchema,
          },
        },
        400: errorResponseSchema,
        401: errorResponseSchema,
        403: errorResponseSchema,
      },
    },
  }, async (request, reply) => {
    const parsed = createBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid template data' },
      });
    }
    try {
      const row = await createCoverTemplate(parsed.data);
      return reply.send({ success: true, data: row });
    } catch (err) {
      if (err instanceof CoverTemplateValidationError) {
        return reply.status(400).send({
          success: false,
          error: { code: 'INVALID_INPUT', message: err.message },
        });
      }
      throw err;
    }
  });

  fastify.patch('/:id', {
    onRequest: [requireAdmin],
    schema: {
      tags: ['Cover Templates'],
      description: 'Update a cover template (admin).',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['id'],
        properties: { id: { type: 'string', format: 'uuid' } },
      },
      body: {
        type: 'object',
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 64 },
          gridSize: { type: 'integer', minimum: 2, maximum: 12 },
          slots: {
            type: 'array',
            minItems: 1,
            maxItems: 12,
            items: {
              type: 'object',
              required: ['x', 'y', 'w', 'h'],
              properties: {
                x: { type: 'integer' },
                y: { type: 'integer' },
                w: { type: 'integer' },
                h: { type: 'integer' },
              },
            },
          },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: templateSchema,
          },
        },
        400: errorResponseSchema,
        401: errorResponseSchema,
        403: errorResponseSchema,
        404: errorResponseSchema,
      },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = updateBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid template data' },
      });
    }
    try {
      const row = await updateCoverTemplate(id, parsed.data);
      if (!row) {
        return reply.status(404).send({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Cover template not found' },
        });
      }
      return reply.send({ success: true, data: row });
    } catch (err) {
      if (err instanceof CoverTemplateValidationError) {
        return reply.status(400).send({
          success: false,
          error: { code: 'INVALID_INPUT', message: err.message },
        });
      }
      throw err;
    }
  });

  fastify.delete('/:id', {
    onRequest: [requireAdmin],
    schema: {
      tags: ['Cover Templates'],
      description: 'Delete a cover template (admin).',
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        required: ['id'],
        properties: { id: { type: 'string', format: 'uuid' } },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
              properties: { id: { type: 'string', format: 'uuid' } },
            },
          },
        },
        401: errorResponseSchema,
        403: errorResponseSchema,
        404: errorResponseSchema,
      },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const row = await deleteCoverTemplate(id);
    if (!row) {
      return reply.status(404).send({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Cover template not found' },
      });
    }
    return reply.send({ success: true, data: row });
  });
};

export default coverTemplateRoutes;
