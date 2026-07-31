import type { FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';

const uuidSchema = z.string().uuid();

/**
 * Parameter names that are expected to be valid UUIDs.
 * Any matching param present in `request.params` will be validated before
 * authentication and before reaching route handlers.
 */
export const UUID_PARAM_KEYS = ['id', 'albumId', 'assetId', 'userId'];

export function isValidUuid(value: unknown): value is string {
  return uuidSchema.safeParse(value).success;
}

export async function validateUuidParams(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const params = request.params as Record<string, unknown> | undefined;
  if (!params) {
    return;
  }

  for (const key of UUID_PARAM_KEYS) {
    const value = params[key];
    if (value !== undefined && !isValidUuid(value)) {
      reply.status(400).send({
        success: false,
        error: { code: 'INVALID_UUID', message: `Invalid UUID parameter: ${key}` },
      });
      return;
    }
  }
}
