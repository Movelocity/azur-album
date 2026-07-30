import path from 'path';
import crypto from 'crypto';
import { mkdir } from 'fs/promises';
import type { FastifyPluginAsync } from 'fastify';
import jwt from 'jsonwebtoken';
import argon2 from 'argon2';
import { z } from 'zod';
import { randomUUID } from 'crypto';
import { eq, and, isNull, gt } from 'drizzle-orm';
import { config } from '@/config.js';
import { db, users, refreshTokens } from '@/db/index.js';
import { requireAuth } from '@/middleware/auth.js';

const registerBodySchema = z.object({
  username: z.string().min(1).max(255),
  password: z.string().min(1).max(255),
  email: z.string().email().optional(),
});

const loginBodySchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

const refreshBodySchema = z.object({
  refreshToken: z.string().min(1),
});

const logoutBodySchema = z.object({
  refreshToken: z.string().min(1),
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

const userSchema = {
  type: 'object',
  properties: {
    id: { type: 'string', format: 'uuid' },
    username: { type: 'string' },
    role: { type: 'string', enum: ['admin', 'user'] },
    status: { type: 'string', enum: ['pending', 'active', 'disabled'] },
  },
};

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function signAccessToken(user: {
  id: string;
  username: string;
  role: 'admin' | 'user';
  status: 'pending' | 'active' | 'disabled';
}): string {
  return jwt.sign(
    {
      id: user.id,
      username: user.username,
      role: user.role,
      status: user.status,
    },
    config.JWT_SECRET,
    { expiresIn: '15m' }
  );
}

function signRefreshToken(userId: string): { token: string; expiresAt: Date } {
  const jti = randomUUID();
  const token = jwt.sign({ sub: userId, jti }, config.JWT_SECRET, {
    expiresIn: '7d',
  });
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  return { token, expiresAt };
}

const authRoutes: FastifyPluginAsync = async (fastify): Promise<void> => {
  fastify.post('/register', {
    schema: {
      tags: ['Authentication'],
      description: 'Register a new user account. The first user becomes an active admin; subsequent users are pending until approved.',
      body: {
        type: 'object',
        required: ['username', 'password'],
        properties: {
          username: { type: 'string', minLength: 1, maxLength: 255 },
          password: { type: 'string', minLength: 1, maxLength: 255 },
          email: { type: 'string', format: 'email' },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: userSchema,
          },
        },
        400: errorResponseSchema,
        409: errorResponseSchema,
      },
    },
  }, async (request, reply) => {
    const parseResult = registerBodySchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid registration data' },
      });
    }

    const { username, password, email } = parseResult.data;

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, username))
      .limit(1);

    if (existing.length > 0) {
      return reply.status(409).send({
        success: false,
        error: { code: 'USERNAME_EXISTS', message: 'Username already exists' },
      });
    }

    const firstUserCheck = await db.select({ id: users.id }).from(users).limit(1);
    const isFirstUser = firstUserCheck.length === 0;

    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const rootPath = path.join(config.DATA_DIR, 'users', username);
    await mkdir(rootPath, { recursive: true });

    const [newUser] = await db
      .insert(users)
      .values({
        username,
        email: email ?? null,
        passwordHash,
        role: isFirstUser ? 'admin' : 'user',
        status: isFirstUser ? 'active' : 'pending',
        rootPath,
      })
      .returning({
        id: users.id,
        username: users.username,
        role: users.role,
        status: users.status,
      });

    return reply.send({ success: true, data: newUser });
  });

  fastify.post('/login', {
    schema: {
      tags: ['Authentication'],
      description: 'Authenticate a user and receive access and refresh tokens.',
      body: {
        type: 'object',
        required: ['username', 'password'],
        properties: {
          username: { type: 'string', minLength: 1 },
          password: { type: 'string', minLength: 1 },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
              properties: {
                accessToken: { type: 'string' },
                refreshToken: { type: 'string' },
                user: userSchema,
              },
            },
          },
        },
        400: errorResponseSchema,
        401: errorResponseSchema,
        403: errorResponseSchema,
      },
    },
  }, async (request, reply) => {
    const parseResult = loginBodySchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid login data' },
      });
    }

    const { username, password } = parseResult.data;

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.username, username))
      .limit(1);

    if (!user) {
      return reply.status(401).send({
        success: false,
        error: { code: 'INVALID_CREDENTIALS', message: 'Invalid username or password' },
      });
    }

    const valid = await argon2.verify(user.passwordHash, password);
    if (!valid) {
      return reply.status(401).send({
        success: false,
        error: { code: 'INVALID_CREDENTIALS', message: 'Invalid username or password' },
      });
    }

    if (user.status !== 'active') {
      return reply.status(403).send({
        success: false,
        error: { code: 'ACCOUNT_INACTIVE', message: 'Account is not active' },
      });
    }

    const accessToken = signAccessToken(user);
    const refresh = signRefreshToken(user.id);
    const tokenHash = hashToken(refresh.token);

    await db.insert(refreshTokens).values({
      userId: user.id,
      tokenHash,
      expiresAt: refresh.expiresAt,
    });

    return reply.send({
      success: true,
      data: {
        accessToken,
        refreshToken: refresh.token,
        user: {
          id: user.id,
          username: user.username,
          role: user.role,
          status: user.status,
        },
      },
    });
  });

  fastify.post('/refresh', {
    schema: {
      tags: ['Authentication'],
      description: 'Obtain a new access token using a valid refresh token.',
      body: {
        type: 'object',
        required: ['refreshToken'],
        properties: {
          refreshToken: { type: 'string', minLength: 1 },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: {
              type: 'object',
              properties: {
                accessToken: { type: 'string' },
              },
            },
          },
        },
        400: errorResponseSchema,
        401: errorResponseSchema,
      },
    },
  }, async (request, reply) => {
    const parseResult = refreshBodySchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid refresh token data' },
      });
    }

    const { refreshToken } = parseResult.data;

    let decoded: { sub: string; jti: string };
    try {
      decoded = jwt.verify(refreshToken, config.JWT_SECRET) as { sub: string; jti: string };
    } catch {
      return reply.status(401).send({
        success: false,
        error: { code: 'INVALID_TOKEN', message: 'Invalid refresh token' },
      });
    }

    const tokenHash = hashToken(refreshToken);
    const now = new Date();

    const [stored] = await db
      .select()
      .from(refreshTokens)
      .where(
        and(
          eq(refreshTokens.tokenHash, tokenHash),
          eq(refreshTokens.userId, decoded.sub),
          gt(refreshTokens.expiresAt, now),
          isNull(refreshTokens.invalidatedAt)
        )
      )
      .limit(1);

    if (!stored) {
      return reply.status(401).send({
        success: false,
        error: { code: 'INVALID_TOKEN', message: 'Refresh token is invalid or expired' },
      });
    }

    const [user] = await db
      .select({
        id: users.id,
        username: users.username,
        role: users.role,
        status: users.status,
      })
      .from(users)
      .where(eq(users.id, decoded.sub))
      .limit(1);

    if (!user || user.status !== 'active') {
      return reply.status(401).send({
        success: false,
        error: { code: 'INVALID_TOKEN', message: 'User not found or inactive' },
      });
    }

    const accessToken = signAccessToken(user);
    return reply.send({ success: true, data: { accessToken } });
  });

  fastify.get('/me', {
    onRequest: [requireAuth],
    schema: {
      tags: ['Authentication'],
      description: 'Get the currently authenticated user.',
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: userSchema,
          },
        },
        401: errorResponseSchema,
      },
    },
  }, async (request, reply) => {
    return reply.send({ success: true, data: request.user });
  });

  fastify.post('/logout', {
    onRequest: [requireAuth],
    schema: {
      tags: ['Authentication'],
      description: 'Invalidate the provided refresh token.',
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        required: ['refreshToken'],
        properties: {
          refreshToken: { type: 'string', minLength: 1 },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
          },
        },
        400: errorResponseSchema,
        401: errorResponseSchema,
      },
    },
  }, async (request, reply) => {
    const parseResult = logoutBodySchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'INVALID_INPUT', message: 'Invalid logout data' },
      });
    }

    const { refreshToken } = parseResult.data;
    const tokenHash = hashToken(refreshToken);

    await db
      .update(refreshTokens)
      .set({ invalidatedAt: new Date() })
      .where(
        and(
          eq(refreshTokens.tokenHash, tokenHash),
          eq(refreshTokens.userId, request.user!.id),
          isNull(refreshTokens.invalidatedAt)
        )
      );

    return reply.send({ success: true });
  });
};

export default authRoutes;
