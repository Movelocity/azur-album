import path from 'path';
import fs from 'fs/promises';
import os from 'os';
import crypto from 'crypto';
import { createReadStream } from 'fs';
import { spawn } from 'child_process';
import { eq, and, inArray, desc, asc, sql, like, gte, lte } from 'drizzle-orm';
import sharp from 'sharp';
import { config } from '@/config.js';
import { db, assets, albums, tags, assetTags, users } from '@/db/index.js';
import { thumbnailQueue, keyframeQueue, scanQueue } from '@/queues/index.js';
import { getKeyframesEnabled } from '@/services/settings-service.js';
import { buildAlbumPath, findOrCreateAlbumPath } from './album-service.js';

export type TagInfo = Pick<typeof tags.$inferSelect, 'id' | 'name' | 'color'>;

export type AssetWithTags = typeof assets.$inferSelect & {
  tags?: TagInfo[];
};

export async function computeChecksum(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = createReadStream(filePath);
    stream.on('error', reject);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

const MIME_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  avi: 'video/x-msvideo',
  mkv: 'video/x-matroska',
  webm: 'video/webm',
  m4v: 'video/mp4',
};

export function getMimeType(filename: string): string {
  const ext = path.extname(filename).toLowerCase().replace(/^\./, '');
  return MIME_TYPES[ext] ?? 'application/octet-stream';
}

export function isImage(mimeType: string): boolean {
  return mimeType.startsWith('image/');
}

export function isVideo(mimeType: string): boolean {
  return mimeType.startsWith('video/');
}

export function isHeicMime(mimeType: string): boolean {
  return mimeType === 'image/heic' || mimeType === 'image/heif';
}

/** ISO BMFF brands that identify HEIF/HEIC containers (incl. HEIC-as-.png from Android). */
const HEIF_BRANDS = new Set([
  'heic',
  'heix',
  'hevc',
  'hevx',
  'heim',
  'heis',
  'hevm',
  'hevs',
  'mif1',
  'msf1',
]);

/**
 * Detect HEIF/HEIC by file header, independent of extension.
 * Sharp's bundled libheif often lacks an HEVC decoder; callers should use ffmpeg.
 */
export async function sniffHeifContainer(filePath: string): Promise<boolean> {
  let handle: fs.FileHandle | null = null;
  try {
    handle = await fs.open(filePath, 'r');
    const buf = Buffer.alloc(64);
    const { bytesRead } = await handle.read(buf, 0, 64, 0);
    if (bytesRead < 12) {
      return false;
    }
    if (buf.toString('ascii', 4, 8) !== 'ftyp') {
      return false;
    }
    const major = buf.toString('ascii', 8, 12);
    if (HEIF_BRANDS.has(major)) {
      return true;
    }
    for (let offset = 16; offset + 4 <= bytesRead; offset += 4) {
      if (HEIF_BRANDS.has(buf.toString('ascii', offset, offset + 4))) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  } finally {
    await handle?.close();
  }
}

/**
 * Prefer content sniffing over a lying extension (common: HEIC saved as .png on Android).
 */
export async function resolveMediaMimeType(filePath: string, filename: string): Promise<string> {
  if (await sniffHeifContainer(filePath)) {
    return 'image/heic';
  }
  return getMimeType(filename);
}

interface RunCommandOptions {
  timeoutMs?: number;
}

function runCommand(command: string, args: string[], options: RunCommandOptions = {}): Promise<string> {
  const timeoutMs = options.timeoutMs ?? config.MEDIA_TIMEOUT_MS ?? 60_000;
  return new Promise((resolve, reject) => {
    const proc = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let killed = false;

    const timer = setTimeout(() => {
      killed = true;
      proc.kill('SIGTERM');
      setTimeout(() => {
        if (!proc.killed) {
          proc.kill('SIGKILL');
        }
      }, 5000);
      reject(new Error(`${command} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    proc.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (killed) {
        return;
      }
      if (code !== 0) {
        reject(new Error(`${command} exited with ${code}: ${stderr || stdout}`.trim()));
      } else {
        resolve(stdout.trim());
      }
    });
  });
}

async function extractVideoFrame(videoPath: string, outputPath: string): Promise<void> {
  // Prefer the first keyframe at or after 1s to avoid a black leading frame.
  try {
    await runCommand('ffmpeg', [
      '-y',
      '-skip_frame',
      'nokey',
      '-i',
      videoPath,
      '-ss',
      '00:00:01',
      '-vframes',
      '1',
      '-q:v',
      '2',
      outputPath,
    ]);
    return;
  } catch {
    // Fall back to a plain 1-second frame if no keyframe is available.
  }

  await runCommand('ffmpeg', [
    '-y',
    '-i',
    videoPath,
    '-ss',
    '00:00:01',
    '-vframes',
    '1',
    '-q:v',
    '2',
    outputPath,
  ]);
}

/** Decode HEIC/HEIF (or any ffmpeg-readable still) to a PNG sharp can process. */
async function extractStillWithFfmpeg(inputPath: string, outputPath: string): Promise<void> {
  await runCommand('ffmpeg', [
    '-y',
    '-i',
    inputPath,
    '-frames:v',
    '1',
    '-update',
    '1',
    outputPath,
  ]);
}

export async function generateVideoPlaceholder(outputPath: string): Promise<string> {
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320">
    <rect width="320" height="320" fill="#2a2a2a"/>
    <polygon points="120,90 120,230 230,160" fill="#ffffff" fill-opacity="0.85"/>
  </svg>`;
  const tmpPath = `${outputPath}.tmp.${Date.now()}.${process.pid}`;
  await sharp(Buffer.from(svg))
    .resize(320, 320, { fit: 'fill' })
    .webp({ quality: 80 })
    .toFile(tmpPath);
  await fs.rename(tmpPath, outputPath);
  return outputPath;
}

const placeholderLocks = new Map<string, Promise<string>>();

export async function ensureVideoPlaceholder(thumbPath: string): Promise<string> {
  const existing = placeholderLocks.get(thumbPath);
  if (existing) {
    return existing;
  }

  const promise = generateVideoPlaceholder(thumbPath).finally(() => {
    placeholderLocks.delete(thumbPath);
  });
  placeholderLocks.set(thumbPath, promise);
  return promise;
}

async function extractVideoMetadata(
  filePath: string
): Promise<{ width?: number; height?: number; duration?: number }> {
  try {
    const output = await runCommand('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height:format=duration',
      '-of',
      'json',
      filePath,
    ]);
    const parsed = JSON.parse(output);
    const stream = parsed.streams?.[0];
    const result: { width?: number; height?: number; duration?: number } = {};
    if (stream?.width) {
      result.width = Number(stream.width);
    }
    if (stream?.height) {
      result.height = Number(stream.height);
    }
    if (stream?.duration) {
      result.duration = Number(stream.duration);
    } else if (parsed.format?.duration) {
      result.duration = Number(parsed.format.duration);
    }
    return result;
  } catch {
    return {};
  }
}

export async function extractMetadata(
  filePath: string,
  mimeType: string
): Promise<{ width?: number; height?: number; duration?: number }> {
  if (isImage(mimeType)) {
    try {
      const metadata = await sharp(filePath).metadata();
      return {
        width: metadata.width,
        height: metadata.height,
      };
    } catch {
      return {};
    }
  }

  if (isVideo(mimeType)) {
    return extractVideoMetadata(filePath);
  }

  return {};
}

export function thumbnailCachePath(
  userId: string,
  assetId: string,
  size: '640' | '320'
): string {
  return path.join(
    config.DATA_DIR,
    'cache',
    'thumbnails',
    userId,
    `${assetId}_${size}.webp`
  );
}

export function keyframeCacheDir(
  username: string,
  relativePath: string
): string {
  return path.join(
    config.DATA_DIR,
    'cache',
    'keyframes',
    username,
    relativePath
  );
}

export function keyframeSampleDir(
  username: string,
  relativePath: string
): string {
  return path.join(keyframeCacheDir(username, relativePath), 'samples');
}

export async function generateThumbnails(
  filePath: string,
  userId: string,
  assetId: string
): Promise<{ thumb640?: string; thumb320?: string }> {
  const mimeType = getMimeType(filePath);
  const heifByContent = !isVideo(mimeType) && (isHeicMime(mimeType) || (await sniffHeifContainer(filePath)));
  if (!isImage(mimeType) && !isVideo(mimeType) && !heifByContent) {
    return {};
  }

  let sourcePath = filePath;
  let tempDir: string | null = null;

  const ensureDecodedSource = async (forceFfmpeg: boolean): Promise<boolean> => {
    const needsFfmpeg = forceFfmpeg || isVideo(mimeType) || heifByContent;
    if (!needsFfmpeg) {
      return true;
    }
    if (!tempDir) {
      tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'azur-thumb-'));
    }
    sourcePath = path.join(tempDir, 'frame.png');
    try {
      if (isVideo(mimeType) && !forceFfmpeg) {
        await extractVideoFrame(filePath, sourcePath);
      } else {
        await extractStillWithFfmpeg(filePath, sourcePath);
      }
      return true;
    } catch {
      return false;
    }
  };

  if (!(await ensureDecodedSource(false))) {
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
    return {};
  }

  const openPipeline = async (): Promise<sharp.Sharp | null> => {
    try {
      const pipeline = sharp(sourcePath);
      // metadata() can succeed for HEVC-HEIF while pixel decode later fails — probe decode.
      await pipeline.clone().rotate().resize(8, 8, { fit: 'inside' }).raw().toBuffer();
      return sharp(sourcePath);
    } catch {
      return null;
    }
  };

  let pipeline = await openPipeline();
  if (!pipeline && !tempDir) {
    // Extension lied (e.g. HEIC as .png) or sharp lacks the codec — ffmpeg fallback.
    if (await ensureDecodedSource(true)) {
      pipeline = await openPipeline();
    }
  }

  if (!pipeline) {
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
    return {};
  }

  const thumb640 = thumbnailCachePath(userId, assetId, '640');
  const thumb320 = thumbnailCachePath(userId, assetId, '320');
  await fs.mkdir(path.dirname(thumb640), { recursive: true });

  const result: { thumb640?: string; thumb320?: string } = {};

  try {
    await fs.access(thumb640);
    result.thumb640 = thumb640;
  } catch {
    const tmp640 = `${thumb640}.tmp.${Date.now()}.${process.pid}`;
    await pipeline
      .clone()
      .resize(640, 640, { fit: sharp.fit.inside, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toFile(tmp640);
    await fs.rename(tmp640, thumb640);
    result.thumb640 = thumb640;
  }

  try {
    await fs.access(thumb320);
    result.thumb320 = thumb320;
  } catch {
    const tmp320 = `${thumb320}.tmp.${Date.now()}.${process.pid}`;
    await pipeline
      .clone()
      .resize(320, 320, { fit: sharp.fit.inside, withoutEnlargement: true })
      .webp({ quality: 75 })
      .toFile(tmp320);
    await fs.rename(tmp320, thumb320);
    result.thumb320 = thumb320;
  }

  if (tempDir) {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
  return result;
}

const thumbnailLocks = new Map<string, Promise<string | null>>();

export async function ensureThumbnail(
  filePath: string,
  userId: string,
  assetId: string
): Promise<string | null> {
  const lockKey = `${userId}:${assetId}`;
  const existing = thumbnailLocks.get(lockKey);
  if (existing) {
    return existing;
  }

  const thumb320 = thumbnailCachePath(userId, assetId, '320');
  try {
    await fs.access(thumb320);
    return thumb320;
  } catch {
    const promise = generateThumbnails(filePath, userId, assetId)
      .then((result) => result.thumb320 ?? null)
      .finally(() => {
        thumbnailLocks.delete(lockKey);
      });
    thumbnailLocks.set(lockKey, promise);
    return promise;
  }
}

export function albumCoverCachePath(albumId: string): string {
  return path.join(
    config.DATA_DIR,
    'cache',
    'thumbnails',
    `${albumId}_cover.webp`
  );
}

/** Pixel size of the standard album cover canvas. */
export const ALBUM_COVER_SIZE = 640;

export async function generateAlbumCoverFromTemplate(
  albumId: string,
  gridSize: number,
  slots: Array<{ x: number; y: number; w: number; h: number }>,
  imagePaths: string[]
): Promise<string | null> {
  if (slots.length === 0 || imagePaths.length === 0) {
    return null;
  }

  const coverPath = albumCoverCachePath(albumId);
  await fs.mkdir(path.dirname(coverPath), { recursive: true });

  const cell = ALBUM_COVER_SIZE / gridSize;
  const count = Math.min(slots.length, imagePaths.length);
  const composites: sharp.OverlayOptions[] = [];

  for (let i = 0; i < count; i++) {
    const slot = slots[i];
    const width = Math.max(1, Math.round(slot.w * cell));
    const height = Math.max(1, Math.round(slot.h * cell));
    const left = Math.round(slot.x * cell);
    const top = Math.round(slot.y * cell);
    const buffer = await sharp(imagePaths[i])
      .resize(width, height, { fit: 'cover', position: 'centre' })
      .toBuffer();
    composites.push({ input: buffer, left, top });
  }

  await sharp({
    create: {
      width: ALBUM_COVER_SIZE,
      height: ALBUM_COVER_SIZE,
      channels: 3,
      background: { r: 24, g: 24, b: 28 },
    },
  })
    .composite(composites)
    .webp({ quality: 80 })
    .toFile(coverPath);

  return coverPath;
}

/** @deprecated Prefer generateAlbumCoverFromTemplate with an explicit layout. */
export async function generateAlbumCoverCollage(
  albumId: string,
  keyframePaths: string[]
): Promise<string | null> {
  const selected = keyframePaths.slice(0, 4);
  if (selected.length === 0) {
    return null;
  }
  const slots = [
    { x: 0, y: 0, w: 1, h: 1 },
    { x: 1, y: 0, w: 1, h: 1 },
    { x: 0, y: 1, w: 1, h: 1 },
    { x: 1, y: 1, w: 1, h: 1 },
  ].slice(0, selected.length);
  return generateAlbumCoverFromTemplate(albumId, 2, slots, selected);
}

export async function deleteAlbumCoverCache(albumId: string): Promise<void> {
  await fs.rm(albumCoverCachePath(albumId), { force: true });
}

export async function deleteAssetFiles(
  asset: typeof assets.$inferSelect,
  username: string
): Promise<void> {
  const originalPath = buildAlbumPath({ username }, asset.relativePath);
  await fs.rm(originalPath, { force: true });

  const thumb640 = thumbnailCachePath(asset.ownerId, asset.id, '640');
  const thumb320 = thumbnailCachePath(asset.ownerId, asset.id, '320');
  const keyframes = keyframeCacheDir(username, asset.relativePath);

  await fs.rm(thumb640, { force: true });
  await fs.rm(thumb320, { force: true });
  await fs.rm(keyframes, { recursive: true, force: true });
}

export async function moveAsset(
  asset: typeof assets.$inferSelect,
  targetAlbum: typeof albums.$inferSelect
): Promise<typeof assets.$inferSelect> {
  if (asset.ownerId !== targetAlbum.ownerId) {
    throw new Error('Asset and target album must belong to the same owner');
  }

  const [owner] = await db
    .select({ username: users.username })
    .from(users)
    .where(eq(users.id, asset.ownerId))
    .limit(1);
  if (!owner) {
    throw new Error('Owner not found');
  }

  const newRelativePath = path.posix.join(
    targetAlbum.relativePath,
    asset.filename
  );

  const existing = await db
    .select({ id: assets.id })
    .from(assets)
    .where(
      and(eq(assets.ownerId, asset.ownerId), eq(assets.relativePath, newRelativePath))
    )
    .limit(1);
  if (existing.length > 0) {
    throw new Error('Asset already exists in target album');
  }

  // Update the database first, then move the physical file after the
  // transaction commits. This ensures a DB failure never leaves the asset at
  // a path that does not match its recorded relativePath.
  // better-sqlite3 requires a sync transaction callback (no async/Promise).
  const [updated] = db.transaction((tx) => {
    return tx
      .update(assets)
      .set({ albumId: targetAlbum.id, relativePath: newRelativePath })
      .where(eq(assets.id, asset.id))
      .returning()
      .all();
  });

  const oldPath = buildAlbumPath(owner, asset.relativePath);
  const newPath = buildAlbumPath(owner, newRelativePath);
  try {
    await fs.mkdir(path.dirname(newPath), { recursive: true });
    await fs.rename(oldPath, newPath);
  } catch (err) {
    console.error(`Failed to move asset from ${oldPath} to ${newPath}:`, err);
    // Schedule a re-index so any inconsistency between DB and filesystem can
    // be reconciled automatically (orphaned records / newly present files).
    await scanQueue.add('scan', { type: 'scan', userId: asset.ownerId });
    throw err;
  }

  // Thumbnail cache path is based on assetId and ownerId, so it does not
  // change when the asset is moved between albums.

  // Move keyframe cache directory after the physical file has moved.
  const oldKeyframes = keyframeCacheDir(owner.username, asset.relativePath);
  const newKeyframes = keyframeCacheDir(owner.username, newRelativePath);
  try {
    await fs.mkdir(path.dirname(newKeyframes), { recursive: true });
    await fs.rename(oldKeyframes, newKeyframes);
  } catch {
    // ignore missing
  }

  return updated;
}

export interface AssetFilter {
  album?: string;
  tags?: string[];
  tagMode?: 'and' | 'or';
  type?: 'image' | 'video';
  dateFrom?: string;
  dateTo?: string;
  q?: string;
  caseInsensitive?: boolean;
  sort?: string;
  page?: number;
  limit?: number;
}

export async function listAssets(
  ownerId: string,
  filter: AssetFilter
): Promise<{
  items: AssetWithTags[];
  total: number;
  page: number;
  limit: number;
}> {
  const page = Math.max(1, filter.page ?? 1);
  const limit = Math.min(100, Math.max(1, filter.limit ?? 20));
  const offset = (page - 1) * limit;

  const conditions: (ReturnType<typeof eq> | ReturnType<typeof and> | ReturnType<typeof like> | ReturnType<typeof gte> | ReturnType<typeof lte> | ReturnType<typeof inArray> | ReturnType<typeof sql>)[] = [
    eq(assets.ownerId, ownerId),
  ];

  if (filter.album) {
    conditions.push(eq(assets.albumId, filter.album));
  }

  if (filter.type) {
    conditions.push(sql`${assets.mimeType} like ${filter.type + '/%'}`);
  }

  if (filter.dateFrom) {
    const from = new Date(filter.dateFrom);
    if (!isNaN(from.getTime())) {
      conditions.push(gte(assets.createdAt, from));
    }
  }

  if (filter.dateTo) {
    const to = new Date(filter.dateTo);
    if (!isNaN(to.getTime())) {
      conditions.push(lte(assets.createdAt, to));
    }
  }

  if (filter.q) {
    conditions.push(
      filter.caseInsensitive
        ? sql`lower(${assets.filename}) like ${`%${filter.q.toLowerCase()}%`}`
        : like(assets.filename, `%${filter.q}%`)
    );
  }

  // Tag filtering
  if (filter.tags && filter.tags.length > 0) {
    if (filter.tagMode === 'or') {
      const assetIdsSubquery = db
        .select({ assetId: assetTags.assetId })
        .from(assetTags)
        .where(inArray(assetTags.tagId, filter.tags));
      conditions.push(inArray(assets.id, assetIdsSubquery));
    } else {
      // AND mode: asset must be associated with every tag
      for (const tagId of filter.tags) {
        const subquery = db
          .select({ assetId: assetTags.assetId })
          .from(assetTags)
          .where(eq(assetTags.tagId, tagId));
        conditions.push(inArray(assets.id, subquery));
      }
    }
  }

  const whereClause = and(...conditions);

  const totalResult = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(assets)
    .where(whereClause);
  const total = totalResult[0]?.count ?? 0;

  let orderBy;
  switch (filter.sort) {
    case 'oldest':
      orderBy = asc(assets.createdAt);
      break;
    case 'name':
      orderBy = asc(assets.filename);
      break;
    case 'size':
      orderBy = desc(assets.fileSize);
      break;
    case 'newest':
    default:
      orderBy = desc(assets.createdAt);
  }

  const rows = await db
    .select()
    .from(assets)
    .where(whereClause)
    .orderBy(orderBy)
    .limit(limit)
    .offset(offset);

  // Attach tags
  const assetIds = rows.map((r) => r.id);
  const tagRows =
    assetIds.length > 0
      ? await db
          .select({
            assetId: assetTags.assetId,
            tagId: tags.id,
            tagName: tags.name,
            tagColor: tags.color,
          })
          .from(assetTags)
          .innerJoin(tags, eq(assetTags.tagId, tags.id))
          .where(inArray(assetTags.assetId, assetIds))
      : [];

  type TagInfo = Pick<typeof tags.$inferSelect, 'id' | 'name' | 'color'>;
  const tagMap = new Map<string, TagInfo[]>();
  for (const row of tagRows) {
    const list = tagMap.get(row.assetId) ?? [];
    list.push({ id: row.tagId, name: row.tagName, color: row.tagColor });
    tagMap.set(row.assetId, list);
  }

  const items = rows.map((row) => ({
    ...row,
    tags: tagMap.get(row.id) ?? [],
  }));

  return { items, total, page, limit };
}

export async function getAssetWithTags(
  ownerId: string,
  id: string
): Promise<AssetWithTags | null> {
  const [asset] = await db
    .select()
    .from(assets)
    .where(and(eq(assets.id, id), eq(assets.ownerId, ownerId)))
    .limit(1);

  if (!asset) {
    return null;
  }

  const tagRows = await db
    .select({
      id: tags.id,
      name: tags.name,
      color: tags.color,
    })
    .from(assetTags)
    .innerJoin(tags, eq(assetTags.tagId, tags.id))
    .where(eq(assetTags.assetId, id));

  return { ...asset, tags: tagRows };
}

export async function deleteAsset(
  ownerId: string,
  id: string
): Promise<{ id: string } | null> {
  const [asset] = await db
    .select()
    .from(assets)
    .where(and(eq(assets.id, id), eq(assets.ownerId, ownerId)))
    .limit(1);
  if (!asset) {
    return null;
  }

  const [owner] = await db
    .select({ username: users.username })
    .from(users)
    .where(eq(users.id, ownerId))
    .limit(1);

  await db.delete(assets).where(eq(assets.id, id));

  if (owner) {
    await deleteAssetFiles(asset, owner.username);
  }

  return { id };
}

export async function dispatchAssetProcessingJobs(
  asset: typeof assets.$inferSelect,
  username: string
): Promise<void> {
  const filePath = buildAlbumPath({ username }, asset.relativePath);

  if (isImage(asset.mimeType)) {
    await thumbnailQueue.add('thumbnail', {
      assetId: asset.id,
      ownerId: asset.ownerId,
      filePath,
      relativePath: asset.relativePath,
      username,
    });
  } else if (isVideo(asset.mimeType)) {
    const keyframesEnabled = await getKeyframesEnabled();
    const thumbnailJob = thumbnailQueue.add('thumbnail', {
      assetId: asset.id,
      ownerId: asset.ownerId,
      filePath,
      relativePath: asset.relativePath,
      username,
    });
    if (keyframesEnabled) {
      await Promise.all([
        keyframeQueue.add('keyframe', {
          assetId: asset.id,
          filePath,
          relativePath: asset.relativePath,
          username,
        }),
        thumbnailJob,
      ]);
    } else {
      await thumbnailJob;
    }
  }
}

const recentThumbnailEnqueueAt = new Map<string, number>();
const THUMBNAIL_ENQUEUE_DEDUP_MS = 30_000;

/**
 * Enqueue thumbnail generation without running sharp/ffmpeg on the caller.
 * Dedupes rapid re-requests for the same asset (e.g. grid stampede).
 */
export async function enqueueThumbnailJob(
  asset: Pick<typeof assets.$inferSelect, 'id' | 'ownerId' | 'relativePath' | 'mimeType'>,
  username: string
): Promise<boolean> {
  if (!isImage(asset.mimeType) && !isVideo(asset.mimeType)) {
    return false;
  }

  const last = recentThumbnailEnqueueAt.get(asset.id) ?? 0;
  if (Date.now() - last < THUMBNAIL_ENQUEUE_DEDUP_MS) {
    return false;
  }
  recentThumbnailEnqueueAt.set(asset.id, Date.now());

  const filePath = buildAlbumPath({ username }, asset.relativePath);
  await thumbnailQueue.add('thumbnail', {
    assetId: asset.id,
    ownerId: asset.ownerId,
    filePath,
    relativePath: asset.relativePath,
    username,
  });
  return true;
}

export async function createAssetFromUpload({
  ownerId,
  albumRelativePath,
  filename,
  filePath,
}: {
  ownerId: string;
  albumRelativePath: string;
  filename: string;
  filePath: string;
}): Promise<typeof assets.$inferSelect> {
  const [owner] = await db
    .select({ username: users.username })
    .from(users)
    .where(eq(users.id, ownerId))
    .limit(1);
  if (!owner) {
    throw new Error('Owner not found');
  }

  const albumId = await findOrCreateAlbumPath(ownerId, albumRelativePath);
  const relativePath = path.posix.join(albumRelativePath, filename);
  const stat = await fs.stat(filePath);
  const mimeType = getMimeType(filename);
  // Defer checksum/metadata to the worker so tus finish stays off the hot path.
  const checksum = `pending:${crypto.randomUUID()}`;

  const [asset] = await db
    .insert(assets)
    .values({
      ownerId,
      albumId,
      filename,
      relativePath,
      fileSize: stat.size,
      mimeType,
      checksum,
      fileMtime: stat.mtime,
      metadata: {},
      status: 'pending',
    })
    .returning();

  await scanQueue.add('finalizeUpload', {
    type: 'finalizeUpload',
    assetId: asset.id,
  });
  return asset;
}

/**
 * Compute checksum/metadata for a freshly uploaded asset, then enqueue media jobs.
 * Runs in the scan worker — never on the tus finish path.
 */
export async function finalizeUploadedAsset(assetId: string): Promise<void> {
  const [asset] = await db.select().from(assets).where(eq(assets.id, assetId)).limit(1);
  if (!asset) {
    return;
  }

  const [owner] = await db
    .select({ username: users.username })
    .from(users)
    .where(eq(users.id, asset.ownerId))
    .limit(1);
  if (!owner) {
    throw new Error('Owner not found');
  }

  const filePath = buildAlbumPath({ username: owner.username }, asset.relativePath);
  try {
    await fs.access(filePath);
  } catch {
    await db
      .update(assets)
      .set({ status: 'error' })
      .where(eq(assets.id, assetId));
    throw new Error(`Uploaded file missing: ${filePath}`);
  }

  const checksum = await computeChecksum(filePath);
  const mimeType = await resolveMediaMimeType(filePath, asset.filename);
  const metadata = await extractMetadata(filePath, mimeType);

  const [updated] = await db
    .update(assets)
    .set({
      checksum,
      mimeType,
      metadata,
      status: 'indexed',
    })
    .where(eq(assets.id, assetId))
    .returning();

  if (updated) {
    await dispatchAssetProcessingJobs(updated, owner.username);
  }
}
