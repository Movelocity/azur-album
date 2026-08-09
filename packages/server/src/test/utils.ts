import { vi } from 'vitest';

export const mockQueues = {
  thumbnailQueue: {
    add: vi.fn(),
    close: vi.fn(),
    getJob: vi.fn(),
    getJobs: vi.fn(),
    getJobCounts: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    isPaused: vi.fn(),
  },
  keyframeQueue: {
    add: vi.fn(),
    close: vi.fn(),
    getJob: vi.fn(),
    getJobs: vi.fn(),
    getJobCounts: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    isPaused: vi.fn(),
  },
  scanQueue: {
    add: vi.fn(),
    close: vi.fn(),
    getJob: vi.fn(),
    getJobs: vi.fn(),
    getJobCounts: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    isPaused: vi.fn(),
  },
  closeQueues: vi.fn(),
};

vi.mock('@/queues/index.js', () => ({
  thumbnailQueue: mockQueues.thumbnailQueue,
  keyframeQueue: mockQueues.keyframeQueue,
  scanQueue: mockQueues.scanQueue,
  closeQueues: mockQueues.closeQueues,
  claimNextJob: vi.fn(),
  completeJob: vi.fn(),
  failJob: vi.fn(),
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
  leftJoin: () => queryChain,
  set: () => queryChain,
  then: (
    onFulfilled?: (value: unknown) => unknown,
    onRejected?: (reason: unknown) => unknown
  ) => nextResult().then(onFulfilled, onRejected),
  execute: () => nextResult(),
};

const statement = {
  get: vi.fn(() => ({ '1': 1 })),
  run: vi.fn(),
  all: vi.fn(() => []),
};

export const mockSqliteClient = {
  prepare: vi.fn(() => statement),
  pragma: vi.fn(),
  close: vi.fn(),
  transaction: vi.fn((fn: () => unknown) => fn),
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
    mockSqliteClient.prepare.mockClear();
    statement.get.mockReset();
    statement.get.mockReturnValue({ '1': 1 });
  },
};

vi.mock('@/db/index.js', async (importOriginal) => {
  const original = (await importOriginal()) as typeof import('@/db/index.js');
  return {
    ...original,
    db: mockDb as unknown as typeof original.db,
    sqliteClient: mockSqliteClient as unknown as typeof original.sqliteClient,
    closeDb: vi.fn(),
  };
});
