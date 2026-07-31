import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { config } from '@/config.js';

export const redisConnection = new Redis(config.REDIS_URL, {
  maxRetriesPerRequest: null,
});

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
}

export type ScanJobData =
  | { type: 'scan'; userId?: string }
  | { type: 'cacheMove'; username: string; oldRelativePath: string; newRelativePath: string }
  | { type: 'cacheCleanup'; ownerId: string; assetId: string; username: string; relativePath: string };

const jobCleanupOptions = {
  removeOnComplete: { count: 100 },
  removeOnFail: { count: 500 },
} as const;

export const thumbnailQueue = new Queue<ThumbnailJobData>('thumbnail', {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 1000 },
    priority: 1,
    ...jobCleanupOptions,
  },
});

export const keyframeQueue = new Queue<KeyframeJobData>('keyframe', {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 2,
    backoff: { type: 'exponential', delay: 2000 },
    priority: 5,
    ...jobCleanupOptions,
  },
});

export const scanQueue = new Queue<ScanJobData>('scan', {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 2,
    backoff: { type: 'fixed', delay: 1000 },
    priority: 9,
    ...jobCleanupOptions,
  },
});

export async function closeQueues(): Promise<void> {
  await thumbnailQueue.close();
  await keyframeQueue.close();
  await scanQueue.close();
  await redisConnection.quit();
}
