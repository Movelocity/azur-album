import os from 'os';
import {
  claimNextJob,
  completeJob,
  failJob,
  keyframeQueue,
  type ClaimedJob,
  type JobQueueName,
  type KeyframeJobData,
  type ScanJobData,
  type ThumbnailJobData,
} from '@/queues/index.js';
import { createLogger } from '@/logger.js';
import { processThumbnailJob } from './thumbnail-worker.js';
import { processKeyframeJob } from './keyframe-worker.js';
import { processScanJob } from './scan-worker.js';

const logger = createLogger();
const POLL_INTERVAL_MS = 500;

export interface WorkersHandle {
  close: () => Promise<void>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runClaimedJob(claimed: ClaimedJob): Promise<void> {
  try {
    let result: unknown;
    switch (claimed.queue) {
      case 'thumbnail':
        await processThumbnailJob(claimed.payload as unknown as ThumbnailJobData);
        break;
      case 'keyframe':
        await processKeyframeJob(
          claimed.payload as unknown as KeyframeJobData,
          keyframeQueue
        );
        break;
      case 'scan':
        result = await processScanJob(claimed.payload as unknown as ScanJobData);
        break;
    }
    completeJob(claimed.id, result);
    logger.info({ queue: claimed.queue, jobId: claimed.id }, 'job completed');
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    failJob(claimed.id, message, claimed.attempts, claimed.maxAttempts, claimed.queue);
    logger.error({ queue: claimed.queue, jobId: claimed.id, err }, 'job failed');
  }
}

function startQueueLoop(
  queue: JobQueueName,
  concurrency: number,
  shouldStop: () => boolean,
  activeRef: { count: number }
): Promise<void> {
  return (async () => {
    while (!shouldStop()) {
      while (activeRef.count < concurrency && !shouldStop()) {
        const claimed = claimNextJob(queue);
        if (!claimed) {
          break;
        }
        activeRef.count += 1;
        void runClaimedJob(claimed).finally(() => {
          activeRef.count -= 1;
        });
      }
      await sleep(POLL_INTERVAL_MS);
    }
  })();
}

/**
 * Start SQLite-backed workers in the current process.
 * Intended to run in a dedicated child process so ffmpeg/sharp work
 * does not share the Fastify event loop, while still living in one container.
 */
export function startWorkers(): WorkersHandle {
  let stopped = false;

  // Lower worker process priority; safe because this runs in a child process.
  try {
    os.setPriority(os.constants.priority.PRIORITY_LOW);
    logger.info('worker process priority lowered');
  } catch {
    // Platform or permission does not support priority changes; ignore.
  }

  // Per-queue active counters so thumbnail backlog cannot starve keyframe/scan.
  const thumbnailActive = { count: 0 };
  const keyframeActive = { count: 0 };
  const scanActive = { count: 0 };

  const loops = [
    startQueueLoop('thumbnail', 2, () => stopped, thumbnailActive),
    startQueueLoop('keyframe', 1, () => stopped, keyframeActive),
    startQueueLoop('scan', 1, () => stopped, scanActive),
  ];

  logger.info('Azur Album workers started');

  return {
    close: async () => {
      stopped = true;
      await Promise.all(loops);
      while (thumbnailActive.count + keyframeActive.count + scanActive.count > 0) {
        await sleep(100);
      }
    },
  };
}
