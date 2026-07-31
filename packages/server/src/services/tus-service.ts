import path from 'node:path';
import fs from 'node:fs/promises';
import type http from 'node:http';
import { Server } from '@tus/server';
import { FileStore } from '@tus/file-store';
import { eq, sql } from 'drizzle-orm';
import { config } from '@/config.js';
import { db, users, assets } from '@/db/index.js';
import { createAssetFromUpload } from '@/services/asset-service.js';
import {
  buildAlbumPath,
  PathValidationError,
} from '@/services/album-service.js';

export const TUS_PATH = '/files/';
export const UPLOADS_DIR = path.join(config.DATA_DIR, '.uploads');

const MAX_FILE_SIZE = 500 * 1024 * 1024; // 500MB
const MAX_FILENAME_LENGTH = 200;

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
  targetAlbumPath?: string | null;
}

export class FilenameValidationError extends PathValidationError {}

export class QuotaExceededError extends Error {
  constructor(message = 'Storage quota exceeded') {
    super(message);
    this.name = 'QuotaExceededError';
  }
}

function parseMetadata(
  metadata: Record<string, string | null> | undefined
): TusMetadata {
  if (!metadata) {
    return {};
  }
  return {
    filename: metadata.filename,
    targetAlbumPath: metadata.targetAlbumPath,
  };
}

export function sanitizeFilename(filename: string): string {
  if (!filename) {
    return 'untitled';
  }

  // Replace path separators with underscores and strip control characters.
  let sanitized = filename
    .replace(/[\\/]/g, '_')
    .replace(/[\x00-\x1F\x7F]/g, '')
    .trim();

  // Strip leading dots to avoid hidden files and traversal-like names.
  sanitized = sanitized.replace(/^\.+/, '');

  if (!sanitized) {
    return 'untitled';
  }

  if (sanitized.length > MAX_FILENAME_LENGTH) {
    const ext = path.extname(sanitized);
    const base = path.basename(sanitized, ext);
    const maxBaseLength = MAX_FILENAME_LENGTH - ext.length;
    sanitized = base.slice(0, Math.max(0, maxBaseLength)) + ext;
  }

  return sanitized;
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function resolveUniqueFilename(
  targetFilePath: string,
  filename: string
): Promise<{ filename: string; targetFilePath: string }> {
  const targetDir = path.dirname(targetFilePath);
  const ext = path.extname(filename);
  const base = path.basename(filename, ext);
  let uniqueFilename = filename;
  let uniquePath = targetFilePath;
  let counter = 1;

  while (await fileExists(uniquePath)) {
    uniqueFilename = `${base} (${counter})${ext}`;
    uniquePath = path.join(targetDir, uniqueFilename);
    counter++;
    if (counter > 1000) {
      throw new Error('Unable to resolve a unique filename');
    }
  }

  return { filename: uniqueFilename, targetFilePath: uniquePath };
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

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / k ** i).toFixed(2))} ${sizes[i]}`;
}

export function checkStorageQuota(
  quota: number,
  used: number,
  additionalBytes: number
): void {
  if (quota <= 0 || additionalBytes <= 0) {
    return;
  }
  if (used + additionalBytes > quota) {
    throw new QuotaExceededError(
      `Storage quota exceeded: ${formatBytes(used)} used of ${formatBytes(
        quota
      )}`
    );
  }
}

export async function assertStorageQuota(
  ownerId: string,
  additionalBytes: number
): Promise<void> {
  if (additionalBytes <= 0) {
    return;
  }

  const [user] = await db
    .select({ storageQuota: users.storageQuota })
    .from(users)
    .where(eq(users.id, ownerId))
    .limit(1);

  const quota = user?.storageQuota ?? 0;

  const [aggregate] = await db
    .select({
      totalSize: sql<number>`coalesce(sum(${assets.fileSize}), 0)`.mapWith(
        Number
      ),
    })
    .from(assets)
    .where(eq(assets.ownerId, ownerId));

  const used = aggregate?.totalSize ?? 0;
  checkStorageQuota(quota, used, additionalBytes);
}

async function resolveTargetFilePath(
  upload: { id: string; metadata?: Record<string, string | null> },
  authUser: NonNullable<AuthenticatedRequest['user']>
): Promise<{
  tempFilePath: string;
  targetFilePath: string;
  albumRelativePath: string;
  filename: string;
  ownerId: string;
}> {
  const { filename: rawFilename, targetAlbumPath } = parseMetadata(
    upload.metadata
  );

  if (!rawFilename || rawFilename.length === 0) {
    throw new FilenameValidationError('Missing required metadata: filename');
  }
  if (!targetAlbumPath || targetAlbumPath.length === 0) {
    throw new PathValidationError('Missing required metadata: targetAlbumPath');
  }

  validateTargetPath(targetAlbumPath);

  const filename = sanitizeFilename(rawFilename);
  if (!filename) {
    throw new FilenameValidationError('Invalid filename after sanitization');
  }

  const [owner] = await db
    .select({ username: users.username })
    .from(users)
    .where(eq(users.id, authUser.id))
    .limit(1);
  if (!owner) {
    throw new Error('Owner not found');
  }

  const relativePath = path.posix.join(targetAlbumPath, filename);
  const targetFilePath = buildAlbumPath(owner, relativePath);
  const tempFilePath = path.join(UPLOADS_DIR, upload.id);

  return {
    tempFilePath,
    targetFilePath,
    albumRelativePath: targetAlbumPath,
    filename,
    ownerId: authUser.id,
  };
}

async function processCompletedUpload(
  req: AuthenticatedRequest,
  upload: {
    id: string;
    size?: number;
    metadata?: Record<string, string | null>;
  }
): Promise<typeof assets.$inferSelect> {
  if (!req.user) {
    throw new Error('Authentication required');
  }

  const { tempFilePath, targetFilePath, albumRelativePath, filename, ownerId } =
    await resolveTargetFilePath(upload, req.user);

  let finalTargetPath = targetFilePath;

  try {
    const stat = await fs.stat(tempFilePath);
    await assertStorageQuota(ownerId, stat.size);

    // Ensure the target album directory exists
    await fs.mkdir(path.dirname(targetFilePath), { recursive: true });

    // Resolve a unique filename so we never silently overwrite existing files.
    const unique = await resolveUniqueFilename(targetFilePath, filename);
    finalTargetPath = unique.targetFilePath;

    // Move the completed upload from the temp directory to the target album path
    await fs.rename(tempFilePath, finalTargetPath);

    // Persist the asset record and dispatch processing jobs
    return await createAssetFromUpload({
      ownerId,
      albumRelativePath,
      filename: unique.filename,
      filePath: finalTargetPath,
    });
  } catch (err) {
    // Best-effort cleanup of both temp and partially-moved target files
    await Promise.all([
      fs.rm(tempFilePath, { force: true }).catch(() => undefined),
      fs.rm(targetFilePath, { force: true }).catch(() => undefined),
      fs.rm(finalTargetPath, { force: true }).catch(() => undefined),
    ]);
    throw err;
  }
}

export const tusServer = new Server({
  relativeLocation: true,
  path: TUS_PATH,
  datastore: new FileStore({ directory: UPLOADS_DIR }),
  maxSize: MAX_FILE_SIZE,
  async onUploadCreate(req, res, upload) {
    const authUser = (req as AuthenticatedRequest).user;
    if (!authUser) {
      return { res, status_code: 401, body: 'Authentication required' };
    }

    const { filename: rawFilename, targetAlbumPath } = parseMetadata(
      upload.metadata
    );

    if (!rawFilename || rawFilename.length === 0) {
      return {
        res,
        status_code: 400,
        body: 'Missing required metadata: filename',
      };
    }
    if (!targetAlbumPath || targetAlbumPath.length === 0) {
      return {
        res,
        status_code: 400,
        body: 'Missing required metadata: targetAlbumPath',
      };
    }

    try {
      validateTargetPath(targetAlbumPath);
    } catch (err) {
      return {
        res,
        status_code: 400,
        body: err instanceof Error ? err.message : 'Invalid album path',
      };
    }

    const filename = sanitizeFilename(rawFilename);
    if (!filename) {
      return { res, status_code: 400, body: 'Invalid filename' };
    }

    // Reject the upload early if the final size is known and would exceed quota.
    if (upload.size !== undefined && !upload.sizeIsDeferred) {
      try {
        await assertStorageQuota(authUser.id, upload.size);
      } catch (quotaErr) {
        if (quotaErr instanceof QuotaExceededError) {
          return {
            res,
            status_code: 507,
            body: quotaErr.message,
          };
        }
        throw quotaErr;
      }
    }

    return { res };
  },
  async onUploadFinish(req, res, upload) {
    try {
      const asset = await processCompletedUpload(
        req as AuthenticatedRequest,
        upload
      );
      return {
        res,
        body: JSON.stringify({ success: true, data: asset }),
      };
    } catch (err) {
      if (err instanceof QuotaExceededError) {
        return { res, status_code: 507, body: err.message };
      }
      if (
        err instanceof FilenameValidationError ||
        err instanceof PathValidationError
      ) {
        return { res, status_code: 400, body: err.message };
      }
      throw err;
    }
  },
});

export async function handleTusRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse
): Promise<void> {
  await tusServer.handle(req, res);
}

export function isTusValidationError(err: unknown): boolean {
  return err instanceof PathValidationError || err instanceof FilenameValidationError;
}
