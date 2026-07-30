import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { requireAuth } from '@/middleware/auth.js';
import {
  createAlbum,
  listAlbumTree,
  getAlbum,
  updateAlbum,
  deleteAlbum,
  listAlbumAssets,
  PathValidationError,
  AlbumNotFoundError,
  DuplicateAlbumError,
} from '@/services/album-service.js';

const createAlbumBodySchema = z.object({
  name: z.string().min(1).max(255),
  parentId: z.string().uuid().optional(),
});

const updateAlbumBodySchema = z.object({
  name: z.string().min(1).max(255).optional(),
  parentId: z.string().uuid().nullable().optional(),
  coverAssetId: z.string().uuid().nullable().optional(),
});

const albumRoutes: FastifyPluginAsync = async (fastify): Promise<void> => {
  fastify.addHook('onRequest', requireAuth);

  fastify.get('/', async (request, reply) => {
    const ownerId = request.user!.id;
    const tree = await listAlbumTree(ownerId);
    return reply.send({ success: true, data: tree });
  });

  fastify.post('/', async (request, reply) => {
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
      throw err;
    }
  });

  fastify.get('/:id', async (request, reply) => {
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

  fastify.patch('/:id', async (request, reply) => {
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
      throw err;
    }
  });

  fastify.delete('/:id', async (request, reply) => {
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

  fastify.get('/:id/assets', async (request, reply) => {
    const { id } = request.params as { id: string };
    const includeTags = (request.query as Record<string, string>)?.tags === 'true';
    const rows = await listAlbumAssets(request.user!.id, id, { includeTags });
    return reply.send({ success: true, data: rows });
  });
};

export default albumRoutes;
