import path from 'path';
import fs from 'fs/promises';
import { eq, and, inArray, or, asc, desc, sql } from 'drizzle-orm';
import { config } from '@/config.js';
import { db, albums, assets, users, tags, assetTags, albumShares } from '@/db/index.js';
import { scanQueue } from '@/queues/index.js';
import {
  deleteAlbumCoverCache,
  enqueueThumbnailJob,
  generateAlbumCoverFromTemplate,
  thumbnailCachePath,
} from '@/services/asset-service.js';
import { getCoverTemplate } from '@/services/cover-template-service.js';

export class PathValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PathValidationError';
  }
}

export class AlbumNotFoundError extends Error {
  constructor(message = 'Album not found') {
    super(message);
    this.name = 'AlbumNotFoundError';
  }
}

export class DuplicateAlbumError extends Error {
  constructor(message = 'Album path already exists') {
    super(message);
    this.name = 'DuplicateAlbumError';
  }
}

export class AlbumAccessDeniedError extends Error {
  constructor(message = 'Access denied') {
    super(message);
    this.name = 'AlbumAccessDeniedError';
  }
}

export type AlbumAccessRole = 'owner' | 'readonly' | 'editor';

export async function getAlbumAccess(
  userId: string,
  albumId: string
): Promise<AlbumAccessRole | null> {
  const [album] = await db.select({ ownerId: albums.ownerId }).from(albums).where(eq(albums.id, albumId)).limit(1);

  if (!album) {
    return null;
  }

  if (album.ownerId === userId) {
    return 'owner';
  }

  const [share] = await db.select({ role: albumShares.role }).from(albumShares).where(and(eq(albumShares.albumId, albumId), eq(albumShares.userId, userId))).limit(1);

  return share?.role ?? null;
}

export async function listSharedAlbumIds(userId: string): Promise<string[]> {
  const rows = await db
    .select({ albumId: albumShares.albumId })
    .from(albumShares)
    .where(eq(albumShares.userId, userId));
  return rows.map((r) => r.albumId);
}

export function buildAlbumPath(
  user: { username: string },
  relativePath: string
): string {
  if (relativePath.includes('\0')) {
    throw new PathValidationError('Null bytes are not allowed');
  }
  if (path.isAbsolute(relativePath)) {
    throw new PathValidationError('Absolute paths are not allowed');
  }
  const normalized = path.normalize(relativePath);
  if (normalized.startsWith('..')) {
    throw new PathValidationError('Path traversal is not allowed');
  }
  return path.join(config.DATA_DIR, 'users', user.username, normalized);
}

export function validateAlbumName(name: string): void {
  if (!name || name.length === 0 || name.length > 255) {
    throw new PathValidationError('Invalid album name length');
  }
  if (name.includes('\0')) {
    throw new PathValidationError('Null bytes are not allowed');
  }
  if (name.includes('/') || name.includes('\\')) {
    throw new PathValidationError('Album name cannot contain path separators');
  }
  if (name === '.' || name === '..') {
    throw new PathValidationError('Invalid album name');
  }
}

function computeRelativePath(parentPath: string | null, name: string): string {
  return parentPath ? path.posix.join(parentPath, name) : name;
}

export async function findOrCreateAlbumPathWithMeta(
  ownerId: string,
  albumRelativePath: string
): Promise<{ id: string; created: boolean }> {
  if (!albumRelativePath || albumRelativePath === '.') {
    throw new PathValidationError('Invalid album path');
  }

  const [existing] = await db
    .select({ id: albums.id })
    .from(albums)
    .where(and(eq(albums.ownerId, ownerId), eq(albums.relativePath, albumRelativePath)))
    .limit(1);
  if (existing) {
    return { id: existing.id, created: false };
  }

  const [owner] = await db.select({ username: users.username }).from(users).where(eq(users.id, ownerId)).limit(1);
  if (!owner) {
    throw new Error('Owner not found');
  }

  const segments = albumRelativePath.split('/');
  let parentId: string | null = null;
  let currentPath = '';
  let createdAny = false;

  for (const name of segments) {
    validateAlbumName(name);
    currentPath = currentPath ? `${currentPath}/${name}` : name;

    const [album] = await db
      .select({ id: albums.id })
      .from(albums)
      .where(and(eq(albums.ownerId, ownerId), eq(albums.relativePath, currentPath)))
      .limit(1);

    if (album) {
      parentId = album.id;
      continue;
    }

    // Persist the album record first; only create the physical directory after
    // the database row exists. This keeps the filesystem consistent with DB.
    const [created] = (await db
      .insert(albums)
      .values({
        ownerId,
        parentId,
        name,
        relativePath: currentPath,
      })
      .returning({ id: albums.id })) as { id: string }[];

    try {
      const albumDir = path.join(config.DATA_DIR, 'users', owner.username, currentPath);
      await fs.mkdir(albumDir, { recursive: true });
    } catch (err) {
      // Directory creation failed; remove the just-inserted record so we do not
      // leave a DB row pointing to a path that does not exist on disk.
      await db.delete(albums).where(eq(albums.id, created.id));
      throw err;
    }

    parentId = created.id;
    createdAny = true;
  }

  return { id: parentId!, created: createdAny };
}

export async function findOrCreateAlbumPath(
  ownerId: string,
  albumRelativePath: string
): Promise<string> {
  const { id } = await findOrCreateAlbumPathWithMeta(ownerId, albumRelativePath);
  return id;
}

export async function createAlbum({
  ownerId,
  parentId,
  name,
}: {
  ownerId: string;
  parentId?: string | null;
  name: string;
}): Promise<typeof albums.$inferSelect> {
  validateAlbumName(name);

  const [owner] = await db.select().from(users).where(eq(users.id, ownerId)).limit(1);
  if (!owner) {
    throw new Error('Owner not found');
  }

  let parentPath: string | null = null;
  if (parentId) {
    const [parent] = await db
      .select()
      .from(albums)
      .where(and(eq(albums.id, parentId), eq(albums.ownerId, ownerId)))
      .limit(1);
    if (!parent) {
      throw new AlbumNotFoundError('Parent album not found');
    }
    if (parent.parentId) {
      throw new PathValidationError('作品集只能创建在顶层相册下');
    }
    parentPath = parent.relativePath;
  }

  const relativePath = computeRelativePath(parentPath, name);

  const existing = await db
    .select({ id: albums.id })
    .from(albums)
    .where(and(eq(albums.ownerId, ownerId), eq(albums.relativePath, relativePath)))
    .limit(1);
  if (existing.length > 0) {
    throw new DuplicateAlbumError();
  }

  // Insert the DB record first so a filesystem failure never leaves an
  // orphaned directory, and an insert failure never creates an empty folder.
  const [album] = await db
    .insert(albums)
    .values({
      ownerId,
      parentId: parentId ?? null,
      name,
      relativePath,
    })
    .returning();

  try {
    const albumDir = buildAlbumPath(owner, relativePath);
    await fs.mkdir(albumDir, { recursive: true });
  } catch (err) {
    // Clean up the DB row if the directory could not be created, preserving
    // atomicity between the record and the filesystem.
    await db.delete(albums).where(eq(albums.id, album.id));
    throw err;
  }

  return album;
}

export type AlbumNode = typeof albums.$inferSelect & {
  children: AlbumNode[];
  coverAsset?: { id: string; filename: string } | null;
  coverUrl?: string | null;
  assetCount?: number;
  /** Per-asset tag id lists for tag filtering on series cards. */
  assetTagSets?: string[][];
};

async function getCoverUrl(album: typeof albums.$inferSelect): Promise<string | null> {
  if (album.coverAssetId || album.coverTemplateId) {
    const version = album.updatedAt instanceof Date ? album.updatedAt.getTime() : Date.now();
    return `/api/albums/${album.id}/cover?v=${version}`;
  }
  return null;
}

async function resolveCoverSourcePath(
  asset: typeof assets.$inferSelect,
  username: string
): Promise<string | null> {
  // Prefer generated thumbnails so collage composition stays fast and consistent.
  const thumb640 = thumbnailCachePath(asset.ownerId, asset.id, '640');
  try {
    await fs.access(thumb640);
    return thumb640;
  } catch {
    // continue
  }

  const thumb320 = thumbnailCachePath(asset.ownerId, asset.id, '320');
  try {
    await fs.access(thumb320);
    return thumb320;
  } catch {
    // continue
  }

  const original = buildAlbumPath({ username }, asset.relativePath);
  try {
    await fs.access(original);
  } catch {
    return null;
  }

  // Never generate thumbnails on the request path — enqueue and use the original.
  await enqueueThumbnailJob(asset, username);
  return original;
}

async function applyTemplateCover(
  albumId: string,
  ownerId: string,
  username: string,
  templateId: string,
  assetIds: string[]
): Promise<void> {
  const template = await getCoverTemplate(templateId);
  if (!template) {
    throw new Error('Cover template not found');
  }
  if (assetIds.length !== template.slots.length) {
    throw new Error(
      `Template requires exactly ${template.slots.length} images, got ${assetIds.length}`
    );
  }

  const rows = await db
    .select()
    .from(assets)
    .where(and(eq(assets.ownerId, ownerId), inArray(assets.id, assetIds)));
  const byId = new Map(rows.map((row) => [row.id, row]));

  const paths: string[] = [];
  for (const id of assetIds) {
    const asset = byId.get(id);
    if (!asset) {
      throw new Error('Cover asset not found');
    }
    const source = await resolveCoverSourcePath(asset, username);
    if (!source) {
      throw new Error(`Cover source unavailable for asset ${asset.filename}`);
    }
    paths.push(source);
  }

  const coverPath = await generateAlbumCoverFromTemplate(
    albumId,
    template.gridSize,
    template.slots,
    paths
  );
  if (!coverPath) {
    throw new Error('Failed to generate cover collage');
  }
}

export async function listAlbumTree(userId: string): Promise<AlbumNode[]> {
  const sharedIds = await listSharedAlbumIds(userId);
  const allAlbums = await db
    .select({
      id: albums.id,
      ownerId: albums.ownerId,
      parentId: albums.parentId,
      name: albums.name,
      relativePath: albums.relativePath,
      coverAssetId: albums.coverAssetId,
      coverTemplateId: albums.coverTemplateId,
      coverAssetIds: albums.coverAssetIds,
      createdAt: albums.createdAt,
      updatedAt: albums.updatedAt,
    })
    .from(albums)
    .where(
      sharedIds.length > 0
        ? or(eq(albums.ownerId, userId), inArray(albums.id, sharedIds))
        : eq(albums.ownerId, userId)
    );

  const map = new Map<string, AlbumNode>();
  for (const album of allAlbums) {
    map.set(album.id, { ...album, children: [], coverAsset: null, coverUrl: null });
  }

  await Promise.all(
    Array.from(map.values()).map(async (node) => {
      node.coverUrl = await getCoverUrl(node);
    })
  );

  const roots: AlbumNode[] = [];
  for (const node of map.values()) {
    if (node.parentId && map.has(node.parentId)) {
      map.get(node.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  return roots;
}

async function resolveSeriesCoverUrl(
  child: typeof albums.$inferSelect
): Promise<string | null> {
  if (child.coverAssetId || child.coverTemplateId) {
    const version = child.updatedAt instanceof Date ? child.updatedAt.getTime() : Date.now();
    return `/api/albums/${child.id}/cover?v=${version}`;
  }

  const [firstImage] = await db
    .select({ id: assets.id })
    .from(assets)
    .where(and(eq(assets.albumId, child.id), sql`${assets.mimeType} like 'image/%'`))
    .orderBy(asc(assets.filename))
    .limit(1);

  if (firstImage) {
    return `/api/assets/${firstImage.id}/thumbnail?size=640`;
  }

  return null;
}

async function loadChildAssetTagSets(childAlbumIds: string[]): Promise<Map<string, string[][]>> {
  if (childAlbumIds.length === 0) {
    return new Map();
  }

  const rows = await db
    .select({
      albumId: assets.albumId,
      assetId: assets.id,
      tagId: tags.id,
    })
    .from(assets)
    .leftJoin(assetTags, eq(assetTags.assetId, assets.id))
    .leftJoin(tags, eq(tags.id, assetTags.tagId))
    .where(inArray(assets.albumId, childAlbumIds));

  const albumAssetTags = new Map<string, Map<string, Set<string>>>();
  for (const row of rows) {
    let assetMap = albumAssetTags.get(row.albumId);
    if (!assetMap) {
      assetMap = new Map();
      albumAssetTags.set(row.albumId, assetMap);
    }
    let tagSet = assetMap.get(row.assetId);
    if (!tagSet) {
      tagSet = new Set();
      assetMap.set(row.assetId, tagSet);
    }
    if (row.tagId) {
      tagSet.add(row.tagId);
    }
  }

  const result = new Map<string, string[][]>();
  for (const albumId of childAlbumIds) {
    const assetMap = albumAssetTags.get(albumId);
    result.set(albumId, assetMap ? Array.from(assetMap.values(), (set) => Array.from(set)) : []);
  }
  return result;
}

async function loadAlbumChildren(parentId: string): Promise<AlbumNode[]> {
  const childRows = await db.select().from(albums).where(eq(albums.parentId, parentId));
  const tagSetsMap = await loadChildAssetTagSets(childRows.map((child) => child.id));

  return Promise.all(
    childRows.map(async (child) => {
      const [countRow] = await db
        .select({ count: sql<number>`count(*)` })
        .from(assets)
        .where(eq(assets.albumId, child.id));

      let coverAsset: { id: string; filename: string } | null = null;
      if (child.coverAssetId) {
        const [asset] = await db
          .select({ id: assets.id, filename: assets.filename })
          .from(assets)
          .where(eq(assets.id, child.coverAssetId))
          .limit(1);
        coverAsset = asset ?? null;
      }

      return {
        ...child,
        children: [],
        coverAsset,
        coverUrl: await resolveSeriesCoverUrl(child),
        assetCount: countRow?.count ?? 0,
        assetTagSets: tagSetsMap.get(child.id) ?? [],
      };
    })
  );
}

export async function getAlbum(
  userId: string,
  id: string
): Promise<AlbumNode | null> {
  const access = await getAlbumAccess(userId, id);
  if (!access) {
    return null;
  }

  const [album] = await db.select().from(albums).where(eq(albums.id, id)).limit(1);

  if (!album) {
    return null;
  }

  let coverAsset: { id: string; filename: string } | null = null;
  if (album.coverAssetId) {
    const [asset] = await db
      .select({ id: assets.id, filename: assets.filename })
      .from(assets)
      .where(eq(assets.id, album.coverAssetId))
      .limit(1);
    coverAsset = asset ?? null;
  }

  const coverUrl = await getCoverUrl(album);
  const children = await loadAlbumChildren(id);

  return { ...album, children, coverAsset, coverUrl };
}

/** Lightweight album row for cover serving — no children / tag graph. */
export type AlbumCoverSource = Pick<
  typeof albums.$inferSelect,
  'id' | 'coverAssetId' | 'coverTemplateId' | 'coverAssetIds'
>;

export async function getAlbumCoverSource(
  userId: string,
  albumId: string
): Promise<AlbumCoverSource | null> {
  const access = await getAlbumAccess(userId, albumId);
  if (!access) {
    return null;
  }

  const [album] = await db
    .select({
      id: albums.id,
      coverAssetId: albums.coverAssetId,
      coverTemplateId: albums.coverTemplateId,
      coverAssetIds: albums.coverAssetIds,
    })
    .from(albums)
    .where(eq(albums.id, albumId))
    .limit(1);

  return album ?? null;
}

export async function updateAlbum(
  ownerId: string,
  id: string,
  updates: {
    name?: string;
    parentId?: string | null;
    coverAssetId?: string | null;
    coverTemplateId?: string | null;
    coverAssetIds?: string[] | null;
  }
): Promise<AlbumNode | null> {
  if (updates.name !== undefined) {
    validateAlbumName(updates.name);
  }

  const [owner] = await db.select().from(users).where(eq(users.id, ownerId)).limit(1);
  if (!owner) {
    throw new Error('Owner not found');
  }

  const [album] = await db
    .select()
    .from(albums)
    .where(and(eq(albums.id, id), eq(albums.ownerId, ownerId)))
    .limit(1);
  if (!album) {
    return null;
  }

  const applyingTemplate =
    updates.coverTemplateId !== undefined && updates.coverTemplateId !== null;
  const clearingTemplate = updates.coverTemplateId === null;
  const applyingSingleCover =
    updates.coverAssetId !== undefined && updates.coverAssetId !== null;
  const clearingSingleCover = updates.coverAssetId === null;

  if (applyingTemplate && applyingSingleCover) {
    throw new Error('Cannot set both coverAssetId and coverTemplateId');
  }

  if (applyingTemplate) {
    const assetIds = updates.coverAssetIds;
    if (!assetIds || !Array.isArray(assetIds) || assetIds.length === 0) {
      throw new Error('coverAssetIds is required when using a cover template');
    }
    await applyTemplateCover(id, ownerId, owner.username, updates.coverTemplateId!, assetIds);
  }

  if (applyingSingleCover) {
    const [asset] = await db
      .select({ id: assets.id })
      .from(assets)
      .where(and(eq(assets.id, updates.coverAssetId!), eq(assets.ownerId, ownerId)))
      .limit(1);
    if (!asset) {
      throw new Error('Cover asset not found');
    }
  }

  let newParentPath: string | null = album.parentId
    ? album.relativePath.split('/').slice(0, -1).join('/') || null
    : null;

  if (updates.parentId !== undefined) {
    if (updates.parentId === null) {
      newParentPath = null;
    } else {
      if (updates.parentId === id) {
        throw new Error('Cannot move album into itself');
      }
      const [parent] = await db
        .select()
        .from(albums)
        .where(and(eq(albums.id, updates.parentId), eq(albums.ownerId, ownerId)))
        .limit(1);
      if (!parent) {
        throw new AlbumNotFoundError('Parent album not found');
      }
      // Prevent moving under own descendant
      if (parent.relativePath.startsWith(album.relativePath + '/')) {
        throw new Error('Cannot move album into its own descendant');
      }
      newParentPath = parent.relativePath;
    }
  }

  const newName = updates.name ?? album.name;
  const newRelativePath = computeRelativePath(newParentPath, newName);

  if (newRelativePath !== album.relativePath) {
    const existing = await db
      .select({ id: albums.id })
      .from(albums)
      .where(and(eq(albums.ownerId, ownerId), eq(albums.relativePath, newRelativePath)))
      .limit(1);
    if (existing.length > 0 && existing[0].id !== id) {
      throw new DuplicateAlbumError();
    }
  }

  const oldRelativePath = album.relativePath;
  const pathChanged = newRelativePath !== oldRelativePath;
  const oldDir = buildAlbumPath(owner, oldRelativePath);
  const newDir = buildAlbumPath(owner, newRelativePath);

  let nextCoverAssetId = album.coverAssetId;
  let nextCoverTemplateId = album.coverTemplateId;
  let nextCoverAssetIds = album.coverAssetIds;

  if (applyingTemplate) {
    nextCoverAssetId = null;
    nextCoverTemplateId = updates.coverTemplateId!;
    nextCoverAssetIds = updates.coverAssetIds!;
  } else if (clearingTemplate) {
    nextCoverTemplateId = null;
    nextCoverAssetIds = null;
  }

  if (applyingSingleCover) {
    nextCoverAssetId = updates.coverAssetId!;
    nextCoverTemplateId = null;
    nextCoverAssetIds = null;
  } else if (clearingSingleCover && !applyingTemplate) {
    nextCoverAssetId = null;
  }

  // Update the database first, then move the physical directory after the
  // transaction commits. If the transaction fails, the filesystem stays intact.
  // better-sqlite3 requires a sync transaction callback (no async/Promise).
  const { updated, assetMoveJobs } = db.transaction((tx) => {
    const jobs: { oldRelativePath: string; newRelativePath: string }[] = [];

    if (pathChanged) {
      // Update relative paths for this album and all descendants
      const descendants = tx
        .select({
          id: albums.id,
          relativePath: albums.relativePath,
        })
        .from(albums)
        .where(eq(albums.ownerId, ownerId))
        .all();

      const toUpdate = descendants.filter(
        (a) => a.id === id || a.relativePath.startsWith(oldRelativePath + '/')
      );

      for (const desc of toUpdate) {
        const updatedPath =
          desc.id === id
            ? newRelativePath
            : newRelativePath + desc.relativePath.slice(oldRelativePath.length);
        tx.update(albums)
          .set({ relativePath: updatedPath })
          .where(eq(albums.id, desc.id))
          .run();
      }

      // Update assets under this album tree
      const affectedAssets = tx
        .select({ id: assets.id, relativePath: assets.relativePath })
        .from(assets)
        .where(eq(assets.ownerId, ownerId))
        .all();

      const oldPrefix = oldRelativePath + '/';
      const assetUpdates = affectedAssets.filter(
        (a) => a.relativePath === oldRelativePath || a.relativePath.startsWith(oldPrefix)
      );

      for (const asset of assetUpdates) {
        const updatedAssetPath =
          asset.relativePath === oldRelativePath
            ? newRelativePath
            : newRelativePath + asset.relativePath.slice(oldRelativePath.length);
        jobs.push({
          oldRelativePath: asset.relativePath,
          newRelativePath: updatedAssetPath,
        });
        tx.update(assets)
          .set({ relativePath: updatedAssetPath })
          .where(eq(assets.id, asset.id))
          .run();
      }
    }

    const [updated] = tx
      .update(albums)
      .set({
        name: newName,
        parentId:
          updates.parentId !== undefined ? updates.parentId : album.parentId,
        coverAssetId: nextCoverAssetId,
        coverTemplateId: nextCoverTemplateId,
        coverAssetIds: nextCoverAssetIds,
      })
      .where(eq(albums.id, id))
      .returning()
      .all();

    return { updated, assetMoveJobs: jobs };
  });

  // Drop stale collage when switching away from template cover.
  if (applyingSingleCover || (clearingTemplate && !applyingTemplate) || clearingSingleCover) {
    if (!nextCoverTemplateId) {
      await deleteAlbumCoverCache(id);
    }
  }

  // Move physical directory only after the DB transaction commits successfully.
  if (pathChanged) {
    try {
      await fs.mkdir(path.dirname(newDir), { recursive: true });
      await fs.rename(oldDir, newDir);
    } catch (err) {
      console.error(
        `Failed to move album directory from ${oldDir} to ${newDir}:`,
        err
      );
      // Schedule a re-index so any inconsistency between DB and filesystem can
      // be reconciled automatically (orphaned records / newly present files).
      await scanQueue.add('scan', { type: 'scan', userId: owner.id });
      throw err;
    }

    // Dispatch cache move jobs to mirror new paths
    for (const job of assetMoveJobs) {
      await scanQueue.add('cacheMove', {
        type: 'cacheMove',
        username: owner.username,
        oldRelativePath: job.oldRelativePath,
        newRelativePath: job.newRelativePath,
      });
    }
  }

  const coverUrl = await getCoverUrl(updated);
  return { ...updated, children: [], coverAsset: null, coverUrl };
}

export type TagInfo = Pick<typeof tags.$inferSelect, 'id' | 'name' | 'color'>;

export type AlbumAssetListItem = typeof assets.$inferSelect & { tags?: TagInfo[] };

export interface ListAlbumAssetsOptions {
  includeTags?: boolean;
  includeStats?: boolean;
  type?: 'image' | 'video';
  q?: string;
  tags?: string[];
  sort?: 'newest' | 'oldest' | 'name' | 'size';
  page?: number;
  limit?: number;
}

export interface AlbumAssetStats {
  imageCount: number;
  videoCount: number;
  totalSize: number;
}

export interface ListAlbumAssetsResult {
  items: AlbumAssetListItem[];
  total: number;
  page: number;
  limit: number;
  stats?: AlbumAssetStats;
}

export async function listAlbumAssets(
  userId: string,
  albumId: string,
  options: ListAlbumAssetsOptions = {}
): Promise<ListAlbumAssetsResult> {
  const access = await getAlbumAccess(userId, albumId);
  if (!access) {
    return { items: [], total: 0, page: 1, limit: 20 };
  }

  const page = Math.max(1, options.page ?? 1);
  const limit = Math.min(100, Math.max(1, options.limit ?? 20));
  const offset = (page - 1) * limit;

  const conditions = [eq(assets.albumId, albumId)];

  if (options.type) {
    conditions.push(sql`${assets.mimeType} like ${`${options.type}/%`}`);
  }

  if (options.q) {
    conditions.push(
      sql`lower(${assets.filename}) like ${`%${options.q.toLowerCase()}%`}`
    );
  }

  if (options.tags && options.tags.length > 0) {
    for (const tagId of options.tags) {
      const subquery = db
        .select({ assetId: assetTags.assetId })
        .from(assetTags)
        .where(eq(assetTags.tagId, tagId));
      conditions.push(inArray(assets.id, subquery));
    }
  }

  const whereClause = and(...conditions);

  const totalResult = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(assets)
    .where(whereClause);
  const total = totalResult[0]?.count ?? 0;

  let orderBy;
  switch (options.sort) {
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

  let items: AlbumAssetListItem[] = rows;
  if (options.includeTags) {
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

    const tagMap = new Map<string, TagInfo[]>();
    for (const row of tagRows) {
      const list = tagMap.get(row.assetId) ?? [];
      list.push({ id: row.tagId, name: row.tagName, color: row.tagColor });
      tagMap.set(row.assetId, list);
    }

    items = rows.map((row) => ({
      ...row,
      tags: tagMap.get(row.id) ?? [],
    }));
  }

  let stats: AlbumAssetStats | undefined;
  if (options.includeStats) {
    const [statsRow] = await db
      .select({
        imageCount: sql<number>`coalesce(sum(case when ${assets.mimeType} like 'image/%' then 1 else 0 end), 0)`.mapWith(
          Number
        ),
        videoCount: sql<number>`coalesce(sum(case when ${assets.mimeType} like 'video/%' then 1 else 0 end), 0)`.mapWith(
          Number
        ),
        totalSize: sql<number>`coalesce(sum(${assets.fileSize}), 0)`.mapWith(Number),
      })
      .from(assets)
      .where(eq(assets.albumId, albumId));
    stats = {
      imageCount: statsRow?.imageCount ?? 0,
      videoCount: statsRow?.videoCount ?? 0,
      totalSize: statsRow?.totalSize ?? 0,
    };
  }

  return { items, total, page, limit, stats };
}

export async function deleteAlbum(
  ownerId: string,
  id: string
): Promise<{ id: string } | null> {
  const [owner] = await db.select().from(users).where(eq(users.id, ownerId)).limit(1);
  if (!owner) {
    throw new Error('Owner not found');
  }

  const [album] = await db
    .select()
    .from(albums)
    .where(and(eq(albums.id, id), eq(albums.ownerId, ownerId)))
    .limit(1);
  if (!album) {
    return null;
  }

  // Collect this album and all descendants
  const allAlbums = await db
    .select({ id: albums.id, relativePath: albums.relativePath })
    .from(albums)
    .where(eq(albums.ownerId, ownerId));

  const albumIds = new Set<string>();
  const collect = (rootId: string, rootPath: string) => {
    albumIds.add(rootId);
    for (const a of allAlbums) {
      if (a.relativePath.startsWith(rootPath + '/')) {
        albumIds.add(a.id);
      }
    }
  };
  collect(id, album.relativePath);

  const albumIdArray = Array.from(albumIds);

  // Collect assets before DB deletion so we can clean caches afterwards
  const assetRows = await db
    .select({ id: assets.id, relativePath: assets.relativePath })
    .from(assets)
    .where(and(eq(assets.ownerId, ownerId), inArray(assets.albumId, albumIdArray)));

  // better-sqlite3 requires a sync transaction callback (no async/Promise).
  db.transaction((tx) => {
    const assetIds = assetRows.map((a) => a.id);

    if (assetIds.length > 0) {
      tx.delete(assets).where(inArray(assets.id, assetIds)).run();
    }

    tx.delete(albums).where(inArray(albums.id, albumIdArray)).run();
  });

  // Delete physical album directory only after the DB transaction commits.
  // A filesystem failure here is logged but does not roll back the database;
  // the directory can be cleaned up later.
  const albumDir = buildAlbumPath(owner, album.relativePath);
  try {
    await fs.rm(albumDir, { recursive: true, force: true });
  } catch (err) {
    console.error(`Failed to delete album directory ${albumDir}:`, err);
  }

  // Dispatch cache cleanup jobs for all assets that lived under this tree
  for (const asset of assetRows) {
    await scanQueue.add('cacheCleanup', {
      type: 'cacheCleanup',
      ownerId: owner.id,
      assetId: asset.id,
      username: owner.username,
      relativePath: asset.relativePath,
    });
  }

  return { id };
}
