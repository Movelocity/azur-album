import os from 'os';
import { Worker } from 'bullmq';
import { redisConnection, keyframeQueue } from '@/queues/index.js';
import { createLogger } from '@/logger.js';
import { processThumbnailJob } from './thumbnail-worker.js';
import { processKeyframeJob } from './keyframe-worker.js';
import { processScanJob } from './scan-worker.js';

const logger = createLogger();

export interface WorkersHandle {
  thumbnailWorker: Worker;
  keyframeWorker: Worker;
  scanWorker: Worker;
  close: () => Promise<void>;
}

function attachLogger(worker: Worker, name: string): void {
  worker.on('completed', (job) => {
    logger.info({ queue: name, jobId: job?.id }, 'job completed');
  });
  worker.on('failed', (job, err) => {
    logger.error({ queue: name, jobId: job?.id, err }, 'job failed');
  });
}

/**
 * Start BullMQ workers in the current process.
 * Intended to run in a dedicated child process so ffmpeg/sharp work
 * does not share the Fastify event loop, while still living in one container.
 */
export function startWorkers(): WorkersHandle {
  const thumbnailWorker = new Worker(
    'thumbnail',
    async (job) => processThumbnailJob(job.data),
    {
      connection: redisConnection,
      concurrency: 2,
    }
  );

  const keyframeWorker = new Worker(
    'keyframe',
    async (job) => processKeyframeJob(job, keyframeQueue),
    {
      connection: redisConnection,
      concurrency: 1,
    }
  );

  const scanWorker = new Worker(
    'scan',
    async (job) => processScanJob(job.data),
    {
      connection: redisConnection,
      concurrency: 1,
    }
  );

  attachLogger(thumbnailWorker, 'thumbnail');
  attachLogger(keyframeWorker, 'keyframe');
  attachLogger(scanWorker, 'scan');

  // Lower worker process priority; safe because this runs in a child process.
  try {
    os.setPriority(os.constants.priority.PRIORITY_LOW);
    logger.info('worker process priority lowered');
  } catch {
    // Platform or permission does not support priority changes; ignore.
  }

  logger.info('Azur Album workers started');

  return {
    thumbnailWorker,
    keyframeWorker,
    scanWorker,
    close: async () => {
      await Promise.all([
        thumbnailWorker.close(),
        keyframeWorker.close(),
        scanWorker.close(),
      ]);
      await redisConnection.quit();
    },
  };
}
