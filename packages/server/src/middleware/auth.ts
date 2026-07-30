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

function tryVerifyToken(token: string): FastifyRequest['user'] | null {
  try {
    return jwt.verify(token, config.JWT_SECRET) as {
      id: string;
      username: string;
      role: 'admin' | 'user';
      status: 'pending' | 'active' | 'disabled';
    };
  } catch {
    return null;
  }
}

export const verifyJwt = async (
  request: FastifyRequest,
  _reply: FastifyReply
): Promise<void> => {
  // Try Authorization header first, fallback to cookie
  const authHeader = request.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const headerToken = authHeader.slice(7).trim();
    const user = tryVerifyToken(headerToken);
    if (user) {
      request.user = user;
      return;
    }
  }

  // Fallback to cookie
  const cookieToken = request.cookies.access_token;
  if (cookieToken) {
    const user = tryVerifyToken(cookieToken);
    if (user) {
      request.user = user;
      return;
    }
  }

  request.user = undefined;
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
