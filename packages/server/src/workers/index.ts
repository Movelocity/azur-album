import { Worker } from 'bullmq';
import { redisConnection } from '@/queues/index.js';
import { processThumbnailJob } from './thumbnail-worker.js';
import { processKeyframeJob } from './keyframe-worker.js';
import { processScanJob } from './scan-worker.js';

export const thumbnailWorker = new Worker(
  'thumbnail',
  async (job) => processThumbnailJob(job.data),
  {
    connection: redisConnection,
    concurrency: 2,
  }
);

export const keyframeWorker = new Worker(
  'keyframe',
  async (job) => processKeyframeJob(job.data),
  {
    connection: redisConnection,
    concurrency: 1,
  }
);

export const scanWorker = new Worker(
  'scan',
  async (job) => processScanJob(job.data),
  {
    connection: redisConnection,
    concurrency: 1,
  }
);

function attachLogger(worker: Worker, name: string): void {
  worker.on('completed', (job) => {
    console.log(`[${name}] completed job ${job?.id ?? 'unknown'}`);
  });
  worker.on('failed', (job, err) => {
    console.error(`[${name}] failed job ${job?.id ?? 'unknown'}:`, err.message);
  });
}

attachLogger(thumbnailWorker, 'thumbnail');
attachLogger(keyframeWorker, 'keyframe');
attachLogger(scanWorker, 'scan');

async function gracefulShutdown(signal: string): Promise<void> {
  console.log(`Received ${signal}. Shutting down workers gracefully...`);
  await Promise.all([
    thumbnailWorker.close(),
    keyframeWorker.close(),
    scanWorker.close(),
  ]);
  await redisConnection.quit();
  process.exit(0);
}

process.on('SIGTERM', () => void gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => void gracefulShutdown('SIGINT'));

console.log('Azur Album workers started');
