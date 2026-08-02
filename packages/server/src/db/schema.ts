import {
  pgEnum,
  pgTable,
  uuid,
  varchar,
  bigint,
  timestamp,
  jsonb,
  smallint,
  real,
  primaryKey,
  foreignKey,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';

export const userRoleEnum = pgEnum('user_role', ['admin', 'user']);
export const shareRoleEnum = pgEnum('share_role', ['readonly', 'editor']);
export const userStatusEnum = pgEnum('user_status', ['pending', 'active', 'disabled']);
export const assetStatusEnum = pgEnum('asset_status', [
  'pending',
  'indexed',
  'ready',
  'error',
  'orphaned',
]);
export const keyframeStatusEnum = pgEnum('keyframe_status', [
  'pending',
  'ready',
  'error',
]);

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  username: varchar('username', { length: 255 }).notNull().unique(),
  email: varchar('email', { length: 255 }).unique(),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  role: userRoleEnum('role').notNull().default('user'),
  status: userStatusEnum('status').notNull().default('pending'),
  rootPath: varchar('root_path', { length: 512 }).notNull(),
  storageQuota: bigint('storage_quota', { mode: 'number' }).notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const refreshTokens = pgTable('refresh_tokens', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: varchar('token_hash', { length: 255 }).notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  invalidatedAt: timestamp('invalidated_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const albums = pgTable(
  'albums',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    parentId: uuid('parent_id'),
    name: varchar('name', { length: 255 }).notNull(),
    relativePath: varchar('relative_path', { length: 512 }).notNull(),
    coverAssetId: uuid('cover_asset_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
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
    // so the FK constraint is intentionally omitted here and should be added in
    // a follow-up migration if strictly required.
    uniqueIndex('albums_owner_relative_path_idx').on(table.ownerId, table.relativePath),
  ]
);

export const assets = pgTable(
  'assets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    albumId: uuid('album_id')
      .notNull()
      .references(() => albums.id, { onDelete: 'cascade' }),
    filename: varchar('filename', { length: 255 }).notNull(),
    relativePath: varchar('relative_path', { length: 512 }).notNull(),
    fileSize: bigint('file_size', { mode: 'number' }).notNull(),
    mimeType: varchar('mime_type', { length: 127 }).notNull(),
    checksum: varchar('checksum', { length: 64 }).notNull(),
    fileMtime: timestamp('file_mtime', { withTimezone: true }).notNull(),
    metadata: jsonb('metadata').notNull().default({}),
    status: assetStatusEnum('status').notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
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

export const tags = pgTable(
  'tags',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 127 }).notNull(),
    color: varchar('color', { length: 7 }),
  },
  (table) => [uniqueIndex('tags_owner_name_idx').on(table.ownerId, table.name)]
);

export const assetTags = pgTable(
  'asset_tags',
  {
    assetId: uuid('asset_id')
      .notNull()
      .references(() => assets.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id')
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

export const albumShares = pgTable(
  'album_shares',
  {
    albumId: uuid('album_id')
      .notNull()
      .references(() => albums.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: shareRoleEnum('role').notNull().default('readonly'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({
      columns: [table.albumId, table.userId],
      name: 'album_shares_pkey',
    }),
  ]
);

export const systemSettings = pgTable('system_settings', {
  key: varchar('key', { length: 64 }).primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const keyframeCaches = pgTable(
  'keyframe_caches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    assetId: uuid('asset_id')
      .notNull()
      .references(() => assets.id, { onDelete: 'cascade' }),
    intervalIndex: smallint('interval_index').notNull(),
    cachePath: varchar('cache_path', { length: 512 }).notNull(),
    selectedFrameTime: real('selected_frame_time').notNull(),
    status: keyframeStatusEnum('status').notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('keyframe_caches_asset_interval_idx').on(
      table.assetId,
      table.intervalIndex
    ),
  ]
);
