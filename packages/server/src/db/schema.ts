import { randomUUID } from 'node:crypto';
import {
  sqliteTable,
  text,
  integer,
  real,
  primaryKey,
  foreignKey,
  uniqueIndex,
  index,
} from 'drizzle-orm/sqlite-core';

export type UserRole = 'admin' | 'user';
export type ShareRole = 'readonly' | 'editor';
export type UserStatus = 'pending' | 'active' | 'disabled';
export type AssetStatus = 'pending' | 'indexed' | 'ready' | 'error' | 'orphaned';
export type KeyframeStatus = 'pending' | 'ready' | 'error';
export type JobQueueName = 'thumbnail' | 'keyframe' | 'scan';
export type JobStatus = 'waiting' | 'active' | 'completed' | 'failed';

/** One rectangular cell in a cover template, in grid units. */
export type CoverSlot = {
  x: number;
  y: number;
  w: number;
  h: number;
};

export const users = sqliteTable('users', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => randomUUID()),
  username: text('username').notNull().unique(),
  email: text('email').unique(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').$type<UserRole>().notNull().default('user'),
  status: text('status').$type<UserStatus>().notNull().default('pending'),
  rootPath: text('root_path').notNull(),
  storageQuota: integer('storage_quota').notNull().default(0),
  createdAt: integer('created_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date()),
});

export const refreshTokens = sqliteTable('refresh_tokens', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => randomUUID()),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
  invalidatedAt: integer('invalidated_at', { mode: 'timestamp_ms' }),
  createdAt: integer('created_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const albums = sqliteTable(
  'albums',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    parentId: text('parent_id'),
    name: text('name').notNull(),
    relativePath: text('relative_path').notNull(),
    coverAssetId: text('cover_asset_id'),
    /** When set, cover is a collage from this template + coverAssetIds. */
    coverTemplateId: text('cover_template_id'),
    /** Ordered asset ids filling cover template slots (JSON array). */
    coverAssetIds: text('cover_asset_ids', { mode: 'json' }).$type<string[] | null>(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
  },
  (table) => [
    foreignKey({
      columns: [table.parentId],
      foreignColumns: [table.id],
      name: 'albums_parent_id_fkey',
    }).onDelete('cascade'),
    // cover_asset_id references assets.id, but assets also references albums.id.
    // Circular foreign keys cannot be expressed in a single Drizzle schema file,
    // so the FK constraint is intentionally omitted here.
    // cover_template_id FK is declared after coverTemplates below.
    uniqueIndex('albums_owner_relative_path_idx').on(table.ownerId, table.relativePath),
  ]
);

/** Admin-defined layouts for multi-image album covers (standard 640×640 canvas). */
export const coverTemplates = sqliteTable('cover_templates', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => randomUUID()),
  name: text('name').notNull(),
  /** Square grid resolution used by the editor (e.g. 6 → 6×6). */
  gridSize: integer('grid_size').notNull().default(6),
  slots: text('slots', { mode: 'json' }).$type<CoverSlot[]>().notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date()),
});

export const assets = sqliteTable(
  'assets',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    albumId: text('album_id')
      .notNull()
      .references(() => albums.id, { onDelete: 'cascade' }),
    filename: text('filename').notNull(),
    relativePath: text('relative_path').notNull(),
    fileSize: integer('file_size').notNull(),
    mimeType: text('mime_type').notNull(),
    checksum: text('checksum').notNull(),
    fileMtime: integer('file_mtime', { mode: 'timestamp_ms' }).notNull(),
    metadata: text('metadata', { mode: 'json' })
      .$type<Record<string, unknown>>()
      .notNull()
      .$defaultFn(() => ({})),
    status: text('status').$type<AssetStatus>().notNull().default('pending'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('assets_owner_relative_path_idx').on(table.ownerId, table.relativePath),
    index('assets_owner_album_idx').on(table.ownerId, table.albumId),
    index('assets_owner_status_idx').on(table.ownerId, table.status),
    index('assets_owner_created_at_idx').on(table.ownerId, table.createdAt),
    index('assets_filename_idx').on(table.filename),
    index('assets_mime_type_idx').on(table.mimeType),
  ]
);

export const tags = sqliteTable(
  'tags',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    color: text('color'),
  },
  (table) => [uniqueIndex('tags_owner_name_idx').on(table.ownerId, table.name)]
);

export const assetTags = sqliteTable(
  'asset_tags',
  {
    assetId: text('asset_id')
      .notNull()
      .references(() => assets.id, { onDelete: 'cascade' }),
    tagId: text('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({
      columns: [table.assetId, table.tagId],
      name: 'asset_tags_pkey',
    }),
  ]
);

export const albumShares = sqliteTable(
  'album_shares',
  {
    albumId: text('album_id')
      .notNull()
      .references(() => albums.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').$type<ShareRole>().notNull().default('readonly'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    primaryKey({
      columns: [table.albumId, table.userId],
      name: 'album_shares_pkey',
    }),
  ]
);

export const systemSettings = sqliteTable('system_settings', {
  key: text('key').primaryKey(),
  value: text('value', { mode: 'json' }).$type<unknown>().notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date()),
});

export const keyframeCaches = sqliteTable(
  'keyframe_caches',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    assetId: text('asset_id')
      .notNull()
      .references(() => assets.id, { onDelete: 'cascade' }),
    intervalIndex: integer('interval_index').notNull(),
    cachePath: text('cache_path').notNull(),
    selectedFrameTime: real('selected_frame_time').notNull(),
    status: text('status').$type<KeyframeStatus>().notNull().default('pending'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex('keyframe_caches_asset_interval_idx').on(table.assetId, table.intervalIndex),
  ]
);

export const jobs = sqliteTable(
  'jobs',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    queue: text('queue').$type<JobQueueName>().notNull(),
    name: text('name').notNull(),
    payload: text('payload', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    status: text('status').$type<JobStatus>().notNull().default('waiting'),
    priority: integer('priority').notNull().default(0),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(3),
    progress: integer('progress').notNull().default(0),
    error: text('error'),
    result: text('result', { mode: 'json' }).$type<unknown>(),
    availableAt: integer('available_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
    startedAt: integer('started_at', { mode: 'timestamp_ms' }),
    finishedAt: integer('finished_at', { mode: 'timestamp_ms' }),
  },
  (table) => [
    index('jobs_queue_status_available_idx').on(
      table.queue,
      table.status,
      table.availableAt,
      table.priority,
      table.createdAt
    ),
  ]
);
