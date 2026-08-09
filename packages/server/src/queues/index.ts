import { and, desc, eq, inArray } from 'drizzle-orm';
import {
  db,
  jobs,
  sqliteClient,
  systemSettings,
  type JobQueueName,
  type JobStatus,
} from '@/db/index.js';
import { randomUUID } from 'node:crypto';

export type { JobQueueName, JobStatus };

export interface ThumbnailJobData {
  assetId: string;
  ownerId: string;
  filePath: string;
  relativePath: string;
  username: string;
}

export interface KeyframeJobData {
  assetId: string;
  filePath: string;
  relativePath: string;
  username: string;
  /** When true, process even if global keyframes setting is disabled. */
  force?: boolean;
}

export type ScanJobData =
  | { type: 'scan'; userId?: string }
  | { type: 'cacheMove'; username: string; oldRelativePath: string; newRelativePath: string }
  | { type: 'cacheCleanup'; ownerId: string; assetId: string; username: string; relativePath: string }
  | { type: 'finalizeUpload'; assetId: string };

export type JobDataMap = {
  thumbnail: ThumbnailJobData;
  keyframe: KeyframeJobData;
  scan: ScanJobData;
};

interface QueueDefaults {
  maxAttempts: number;
  priority: number;
  backoffMs: number;
  backoffType: 'exponential' | 'fixed';
}

const QUEUE_DEFAULTS: Record<JobQueueName, QueueDefaults> = {
  thumbnail: { maxAttempts: 3, priority: 1, backoffMs: 1000, backoffType: 'exponential' },
  keyframe: { maxAttempts: 2, priority: 5, backoffMs: 2000, backoffType: 'exponential' },
  scan: { maxAttempts: 2, priority: 9, backoffMs: 1000, backoffType: 'fixed' },
};

const COMPLETED_KEEP = 100;
const FAILED_KEEP = 500;

type JobRow = typeof jobs.$inferSelect;

function pauseKey(queue: JobQueueName): string {
  return `queue_paused:${queue}`;
}

function toMs(value: Date | number | null | undefined): number | null {
  if (value == null) return null;
  return value instanceof Date ? value.getTime() : value;
}

export class JobHandle<T = Record<string, unknown>> {
  constructor(
    private readonly row: JobRow,
    private readonly queueName: JobQueueName
  ) {}

  get id(): string {
    return this.row.id;
  }

  get data(): T {
    return this.row.payload as T;
  }

  get progress(): number {
    return this.row.progress;
  }

  get failedReason(): string | undefined {
    return this.row.error ?? undefined;
  }

  get returnvalue(): unknown {
    return this.row.result ?? undefined;
  }

  async getState(): Promise<JobStatus | 'paused' | 'delayed'> {
    const paused = await isQueuePaused(this.queueName);
    if (paused && this.row.status === 'waiting') {
      return 'paused';
    }
    const availableAt = toMs(this.row.availableAt) ?? 0;
    if (this.row.status === 'waiting' && availableAt > Date.now()) {
      return 'delayed';
    }
    return this.row.status;
  }

  async retry(): Promise<void> {
    const now = new Date();
    await db
      .update(jobs)
      .set({
        status: 'waiting',
        error: null,
        progress: 0,
        result: null,
        availableAt: now,
        startedAt: null,
        finishedAt: null,
        updatedAt: now,
      })
      .where(eq(jobs.id, this.row.id));
  }
}

async function isQueuePaused(queue: JobQueueName): Promise<boolean> {
  const [row] = await db
    .select({ value: systemSettings.value })
    .from(systemSettings)
    .where(eq(systemSettings.key, pauseKey(queue)))
    .limit(1);
  if (!row || typeof row.value !== 'object' || row.value === null) {
    return false;
  }
  return Boolean((row.value as { paused?: boolean }).paused);
}

async function setQueuePaused(queue: JobQueueName, paused: boolean): Promise<void> {
  const now = new Date();
  await db
    .insert(systemSettings)
    .values({
      key: pauseKey(queue),
      value: { paused },
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: systemSettings.key,
      set: { value: { paused }, updatedAt: now },
    });
}

function trimJobs(queue: JobQueueName): void {
  const completed = sqliteClient
    .prepare(
      `SELECT id FROM jobs WHERE queue = ? AND status = 'completed' ORDER BY finished_at DESC`
    )
    .all(queue) as Array<{ id: string }>;
  if (completed.length > COMPLETED_KEEP) {
    const drop = completed.slice(COMPLETED_KEEP).map((r) => r.id);
    const placeholders = drop.map(() => '?').join(',');
    sqliteClient.prepare(`DELETE FROM jobs WHERE id IN (${placeholders})`).run(...drop);
  }

  const failed = sqliteClient
    .prepare(
      `SELECT id FROM jobs WHERE queue = ? AND status = 'failed' ORDER BY finished_at DESC`
    )
    .all(queue) as Array<{ id: string }>;
  if (failed.length > FAILED_KEEP) {
    const drop = failed.slice(FAILED_KEEP).map((r) => r.id);
    const placeholders = drop.map(() => '?').join(',');
    sqliteClient.prepare(`DELETE FROM jobs WHERE id IN (${placeholders})`).run(...drop);
  }
}

export class SqliteQueue<Q extends JobQueueName> {
  constructor(private readonly queueName: Q) {}

  async add(
    name: string,
    data: JobDataMap[Q],
    opts?: { priority?: number }
  ): Promise<{ id: string }> {
    const defaults = QUEUE_DEFAULTS[this.queueName];
    const id = randomUUID();
    const now = new Date();
    await db.insert(jobs).values({
      id,
      queue: this.queueName,
      name,
      payload: data as Record<string, unknown>,
      status: 'waiting',
      priority: opts?.priority ?? defaults.priority,
      attempts: 0,
      maxAttempts: defaults.maxAttempts,
      progress: 0,
      availableAt: now,
      createdAt: now,
      updatedAt: now,
    });
    trimJobs(this.queueName);
    return { id };
  }

  async getJob(id: string): Promise<JobHandle<JobDataMap[Q]> | null> {
    const [row] = await db.select().from(jobs).where(eq(jobs.id, id)).limit(1);
    if (!row || row.queue !== this.queueName) {
      return null;
    }
    return new JobHandle<JobDataMap[Q]>(row, this.queueName);
  }

  async getJobs(
    states: Array<JobStatus | 'paused' | 'delayed'>,
    start = 0,
    end = 100
  ): Promise<Array<JobHandle<JobDataMap[Q]>>> {
    const statusFilter = new Set<JobStatus>();
    for (const state of states) {
      if (state === 'paused' || state === 'delayed') {
        statusFilter.add('waiting');
      } else {
        statusFilter.add(state);
      }
    }

    const rows = await db
      .select()
      .from(jobs)
      .where(and(eq(jobs.queue, this.queueName), inArray(jobs.status, [...statusFilter])))
      .orderBy(desc(jobs.createdAt))
      .limit(Math.max(0, end - start + 1))
      .offset(Math.max(0, start));

    return rows.map((row) => new JobHandle<JobDataMap[Q]>(row, this.queueName));
  }

  async getJobCounts(
    ...types: Array<JobStatus | 'paused' | 'delayed'>
  ): Promise<Record<string, number>> {
    const paused = await isQueuePaused(this.queueName);
    const now = Date.now();
    const rows = await db
      .select({
        status: jobs.status,
        availableAt: jobs.availableAt,
      })
      .from(jobs)
      .where(eq(jobs.queue, this.queueName));

    const counts: Record<string, number> = {
      waiting: 0,
      active: 0,
      completed: 0,
      failed: 0,
      paused: 0,
      delayed: 0,
    };

    for (const row of rows) {
      const availableAt = toMs(row.availableAt) ?? 0;
      if (row.status === 'waiting') {
        if (paused) {
          counts.paused += 1;
        } else if (availableAt > now) {
          counts.delayed += 1;
        } else {
          counts.waiting += 1;
        }
      } else {
        counts[row.status] = (counts[row.status] ?? 0) + 1;
      }
    }

    if (types.length === 0) {
      return counts;
    }
    const filtered: Record<string, number> = {};
    for (const type of types) {
      filtered[type] = counts[type] ?? 0;
    }
    return filtered;
  }

  async pause(): Promise<void> {
    await setQueuePaused(this.queueName, true);
  }

  async resume(): Promise<void> {
    await setQueuePaused(this.queueName, false);
  }

  async isPaused(): Promise<boolean> {
    return isQueuePaused(this.queueName);
  }
}

export interface ClaimedJob {
  id: string;
  queue: JobQueueName;
  name: string;
  payload: Record<string, unknown>;
  attempts: number;
  maxAttempts: number;
}

/**
 * Atomically claim the next waiting job for a queue.
 * Returns null when paused or no eligible job exists.
 */
export function claimNextJob(queue: JobQueueName): ClaimedJob | null {
  const pausedRow = sqliteClient
    .prepare(`SELECT value FROM system_settings WHERE key = ?`)
    .get(pauseKey(queue)) as { value: string } | undefined;
  if (pausedRow) {
    try {
      const parsed = JSON.parse(pausedRow.value) as { paused?: boolean };
      if (parsed.paused) {
        return null;
      }
    } catch {
      // ignore malformed pause flag
    }
  }

  const now = Date.now();
  return sqliteClient.transaction(() => {
    const row = sqliteClient
      .prepare(
        `SELECT id FROM jobs
         WHERE queue = ? AND status = 'waiting' AND available_at <= ?
         ORDER BY priority ASC, created_at ASC
         LIMIT 1`
      )
      .get(queue, now) as { id: string } | undefined;
    if (!row) {
      return null;
    }

    const updated = sqliteClient
      .prepare(
        `UPDATE jobs
         SET status = 'active', attempts = attempts + 1, started_at = ?, updated_at = ?
         WHERE id = ? AND status = 'waiting'`
      )
      .run(now, now, row.id);
    if (updated.changes !== 1) {
      return null;
    }

    const claimed = sqliteClient
      .prepare(
        `SELECT id, queue, name, payload, attempts, max_attempts AS maxAttempts
         FROM jobs WHERE id = ?`
      )
      .get(row.id) as {
      id: string;
      queue: JobQueueName;
      name: string;
      payload: string;
      attempts: number;
      maxAttempts: number;
    };

    return {
      id: claimed.id,
      queue: claimed.queue,
      name: claimed.name,
      payload: JSON.parse(claimed.payload) as Record<string, unknown>,
      attempts: claimed.attempts,
      maxAttempts: claimed.maxAttempts,
    };
  })();
}

export function completeJob(id: string, result?: unknown): void {
  const now = Date.now();
  sqliteClient
    .prepare(
      `UPDATE jobs
       SET status = 'completed', progress = 100, result = ?, error = NULL,
           finished_at = ?, updated_at = ?
       WHERE id = ?`
    )
    .run(result === undefined ? null : JSON.stringify(result), now, now, id);
}

export function failJob(
  id: string,
  error: string,
  attempts: number,
  maxAttempts: number,
  queue: JobQueueName
): void {
  const defaults = QUEUE_DEFAULTS[queue];
  const now = Date.now();
  if (attempts < maxAttempts) {
    const delay =
      defaults.backoffType === 'exponential'
        ? defaults.backoffMs * 2 ** Math.max(0, attempts - 1)
        : defaults.backoffMs;
    sqliteClient
      .prepare(
        `UPDATE jobs
         SET status = 'waiting', error = ?, available_at = ?, started_at = NULL, updated_at = ?
         WHERE id = ?`
      )
      .run(error, now + delay, now, id);
    return;
  }

  sqliteClient
    .prepare(
      `UPDATE jobs
       SET status = 'failed', error = ?, finished_at = ?, updated_at = ?
       WHERE id = ?`
    )
    .run(error, now, now, id);
}

export const thumbnailQueue = new SqliteQueue('thumbnail');
export const keyframeQueue = new SqliteQueue('keyframe');
export const scanQueue = new SqliteQueue('scan');

export async function closeQueues(): Promise<void> {
  // SQLite-backed queues have no network connections to close.
}
