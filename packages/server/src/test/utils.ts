import { vi } from 'vitest';

export const mockRedis = {
  ping: vi.fn(),
};

export const mockQueues = {
  thumbnailQueue: { add: vi.fn(), close: vi.fn() },
  keyframeQueue: { add: vi.fn(), close: vi.fn() },
  scanQueue: { add: vi.fn(), close: vi.fn() },
  closeQueues: vi.fn(),
};

vi.mock('@/queues/index.js', () => ({
  redisConnection: mockRedis,
  thumbnailQueue: mockQueues.thumbnailQueue,
  keyframeQueue: mockQueues.keyframeQueue,
  scanQueue: mockQueues.scanQueue,
  closeQueues: mockQueues.closeQueues,
}));

vi.mock('argon2', () => ({
  default: {
    hash: vi.fn(() => Promise.resolve('hashed-password')),
    verify: vi.fn(() => Promise.resolve(true)),
    argon2id: 'argon2id',
  },
}));

let resultQueue: unknown[] = [];
let callIndex = 0;

function nextResult() {
  if (callIndex >= resultQueue.length) {
    return Promise.resolve([]);
  }
  return Promise.resolve(resultQueue[callIndex++]);
}

const queryChain = {
  from: () => queryChain,
  where: () => queryChain,
  limit: () => queryChain,
  orderBy: () => queryChain,
  groupBy: () => queryChain,
  offset: () => queryChain,
  returning: () => queryChain,
  values: () => queryChain,
  innerJoin: () => queryChain,
  set: () => queryChain,
  then: (
    onFulfilled?: (value: unknown) => unknown,
    onRejected?: (reason: unknown) => unknown
  ) => nextResult().then(onFulfilled, onRejected),
  execute: () => nextResult(),
};

export const mockDb = {
  execute: vi.fn(),
  select: vi.fn(() => queryChain),
  insert: vi.fn(() => queryChain),
  update: vi.fn(() => queryChain),
  delete: vi.fn(() => queryChain),
  setResults: (results: unknown[]) => {
    resultQueue = results;
    callIndex = 0;
  },
  clear: () => {
    resultQueue = [];
    callIndex = 0;
    mockDb.execute.mockReset();
    mockDb.select.mockClear();
    mockDb.insert.mockClear();
    mockDb.update.mockClear();
    mockDb.delete.mockClear();
  },
};

vi.mock('@/db/index.js', async (importOriginal) => {
  const original = (await importOriginal()) as typeof import('@/db/index.js');
  return {
    ...original,
    db: mockDb as unknown as typeof original.db,
  };
});
