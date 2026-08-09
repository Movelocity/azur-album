import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { config } from '@/config.js';
import * as schema from './schema.js';

fs.mkdirSync(path.dirname(config.DATABASE_PATH), { recursive: true });

const sqlite: Database.Database = new Database(config.DATABASE_PATH);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('busy_timeout = 5000');
sqlite.pragma('foreign_keys = ON');

export const db = drizzle(sqlite, { schema });

/** Close the SQLite connection (replaces the former pg Pool.end). */
export function closeDb(): void {
  sqlite.close();
}

/** Expose the raw driver for atomic claim transactions and health checks. */
export const sqliteClient: Database.Database = sqlite;

export type Db = typeof db;
export * from './schema.js';
