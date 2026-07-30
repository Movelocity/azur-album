import path from 'node:path';
import fs from 'node:fs/promises';
import type http from 'node:http';
import { Server } from '@tus/server';
import { FileStore } from '@tus/file-store';
import { eq } from 'drizzle-orm';
import { config } from '@/config.js';
import { db, users } from '@/db/index.js';
import { createAssetFromUpload } from '@/services/asset-service.js';
import {
  buildAlbumPath,
  PathValidationError,
} from '@/services/album-service.js';

export const TUS_PATH = '/files/';
export const UPLOADS_DIR = path.join(config.DATA_DIR, '.uploads');

const MAX_FILE_SIZE = 500 * 1024 * 1024; // 500MB

interface AuthenticatedRequest extends http.IncomingMessage {
  user?: {
    id: string;
    username: string;
    role: 'admin' | 'user';
    status: 'pending' | 'active' | 'disabled';
  };
}

interface TusMetadata {
  filename?: string | null;
  userId?: string | null;
  targetAlbumPath?: string | null;
}

function parseMetadata(metadata: Record<string, string | null> | undefined): TusMetadata {
  if (!metadata) {
    return {};
  }
  return {
    filename: metadata.filename,
    userId: metadata.userId,
    targetAlbumPath: metadata.targetAlbumPath,
  };
}

function validateTargetPath(targetAlbumPath: string): void {
  if (!targetAlbumPath || targetAlbumPath === '.') {
    throw new PathValidationError('Invalid album path');
  }
  if (targetAlbumPath.includes('\0')) {
    throw new PathValidationError('Null bytes are not allowed');
  }
  if (path.isAbsolute(targetAlbumPath)) {
    throw new PathValidationError('Absolute paths are not allowed');
  }
  const normalized = path.normalize(targetAlbumPath);
  if (normalized.startsWith('..')) {
    throw new PathValidationError('Path traversal is not allowed');
  }
}

async function resolveTargetFilePath(
  upload: { id: string; metadata?: Record<string, string | null> },
  authUser: NonNullable<AuthenticatedRequest['user']>
): Promise<{ tempFilePath: string; targetFilePath: string; albumRelativePath: string; filename: string; ownerId: string }> {
  const { filename, userId, targetAlbumPath } = parseMetadata(upload.metadata);

  if (!filename || filename.length === 0) {
    throw new Error('Missing required metadata: filename');
  }
  if (!userId || userId.length === 0) {
    throw new Error('Missing required metadata: userId');
  }
  if (!targetAlbumPath || targetAlbumPath.length === 0) {
    throw new Error('Missing required metadata: targetAlbumPath');
  }
  if (authUser.id !== userId) {
    throw new Error('Metadata userId does not match authenticated user');
  }

  validateTargetPath(targetAlbumPath);

  const [owner] = await db
    .select({ username: users.username })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!owner) {
    throw new Error('Owner not found');
  }

  const relativePath = path.posix.join(targetAlbumPath, filename);
  const targetFilePath = buildAlbumPath(owner, relativePath);
  const tempFilePath = path.join(UPLOADS_DIR, upload.id);

  return { tempFilePath, targetFilePath, albumRelativePath: targetAlbumPath, filename, ownerId: userId };
}

async function processCompletedUpload(
  req: AuthenticatedRequest,
  upload: { id: string; metadata?: Record<string, string | null> }
): Promise<void> {
  if (!req.user) {
    throw new Error('Authentication required');
  }

  const { tempFilePath, targetFilePath, albumRelativePath, filename, ownerId } =
    await resolveTargetFilePath(upload, req.user);

  try {
    // Ensure the target album directory exists
    await fs.mkdir(path.dirname(targetFilePath), { recursive: true });

    // Move the completed upload from the temp directory to the target album path
    await fs.rename(tempFilePath, targetFilePath);

    // Persist the asset record and dispatch processing jobs
    await createAssetFromUpload({
      ownerId,
      albumRelativePath,
      filename,
      filePath: targetFilePath,
    });
  } catch (err) {
    // Best-effort cleanup of both temp and partially-moved target files
    await Promise.all([
      fs.rm(tempFilePath, { force: true }).catch(() => undefined),
      fs.rm(targetFilePath, { force: true }).catch(() => undefined),
    ]);
    throw err;
  }
}

export const tusServer = new Server({
  relativeLocation: true,
  path: TUS_PATH,
  datastore: new FileStore({ directory: UPLOADS_DIR }),
  maxSize: MAX_FILE_SIZE,
  async onUploadFinish(req, res, upload) {
    await processCompletedUpload(req as AuthenticatedRequest, upload);
    return { res };
  },
});

export async function handleTusRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse
): Promise<void> {
  await tusServer.handle(req, res);
}

export function isTusValidationError(err: unknown): boolean {
  return err instanceof PathValidationError;
}
