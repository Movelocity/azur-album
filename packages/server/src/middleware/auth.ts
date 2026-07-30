import type { FastifyRequest, FastifyReply } from 'fastify';
import jwt from 'jsonwebtoken';
import { config } from '@/config.js';

declare module 'fastify' {
  interface FastifyRequest {
    user?: {
      id: string;
      username: string;
      role: 'admin' | 'user';
      status: 'pending' | 'active' | 'disabled';
    };
  }
}

export const verifyJwt = async (
  request: FastifyRequest,
  _reply: FastifyReply
): Promise<void> => {
  const authHeader = request.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    request.user = undefined;
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    request.user = undefined;
    return;
  }

  try {
    const decoded = jwt.verify(token, config.JWT_SECRET) as {
      id: string;
      username: string;
      role: 'admin' | 'user';
      status: 'pending' | 'active' | 'disabled';
    };
    request.user = decoded;
  } catch {
    request.user = undefined;
  }
};

export const requireAuth = async (
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> => {
  if (!request.user) {
    return reply.status(401).send({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
    });
  }
};

export const requireAdmin = async (
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> => {
  if (!request.user) {
    return reply.status(401).send({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
    });
  }

  if (request.user.role !== 'admin') {
    return reply.status(403).send({
      success: false,
      error: { code: 'FORBIDDEN', message: 'Admin access required' },
    });
  }
};
