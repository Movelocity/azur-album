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
  // Priority: Authorization header > cookie
  let token: string | undefined;

  const authHeader = request.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else if (request.cookies.access_token) {
    token = request.cookies.access_token;
  }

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
