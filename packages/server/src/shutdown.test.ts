import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createShutdownHandler } from '@/shutdown.js';

vi.mock('@/db/index.js', () => ({
  pool: { end: vi.fn() },
}));

vi.mock('@/queues/index.js', () => ({
  closeQueues: vi.fn(),
}));

const mockExit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);

describe('createShutdownHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('closes Fastify, queues/Redis, and the DB pool in order', async () => {
    const { pool } = await import('@/db/index.js');
    const { closeQueues } = await import('@/queues/index.js');

    const app = {
      close: vi.fn(),
      log: { info: vi.fn(), error: vi.fn() },
    };

    const shutdown = createShutdownHandler(app as never);
    await shutdown('SIGTERM');

    expect(app.close).toHaveBeenCalledTimes(1);
    expect(closeQueues).toHaveBeenCalledTimes(1);
    expect(pool.end).toHaveBeenCalledTimes(1);
    expect(mockExit).toHaveBeenCalledWith(0);
  });

  it('stops worker child process when stopWorker is provided', async () => {
    const stopWorker = vi.fn().mockResolvedValue(undefined);
    const app = {
      close: vi.fn(),
      log: { info: vi.fn(), error: vi.fn() },
    };

    const shutdown = createShutdownHandler(app as never, { stopWorker });
    await shutdown('SIGTERM');

    expect(stopWorker).toHaveBeenCalledTimes(1);
  });

  it('logs errors and still exits when closing fails', async () => {
    const { pool } = await import('@/db/index.js');
    const { closeQueues } = await import('@/queues/index.js');

    const app = {
      close: vi.fn().mockRejectedValue(new Error('close failed')),
      log: { info: vi.fn(), error: vi.fn() },
    };
    vi.mocked(closeQueues).mockRejectedValue(new Error('queues failed'));
    vi.mocked(pool.end).mockRejectedValue(new Error('pool failed'));

    const shutdown = createShutdownHandler(app as never);
    await shutdown('SIGINT');

    expect(app.log.error).toHaveBeenCalledTimes(3);
    expect(mockExit).toHaveBeenCalledWith(0);
  });
});
