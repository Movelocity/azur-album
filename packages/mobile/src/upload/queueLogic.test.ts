import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MAX_CONCURRENT,
  enqueueFiles,
  markProgress,
  nextItemsToStart,
  restoreInterruptedUploads,
  type PersistedUploadItem,
} from './queueLogic';

function item(partial: Partial<PersistedUploadItem> & Pick<PersistedUploadItem, 'id' | 'status'>): PersistedUploadItem {
  return {
    localUri: 'file:///a',
    filename: 'a.jpg',
    mimeType: 'image/jpeg',
    bytesTotal: 10,
    bytesUploaded: 0,
    progress: 0,
    targetAlbumPath: '旅行',
    updatedAt: 1,
    ...partial,
  };
}

describe('nextItemsToStart', () => {
  it('respects default concurrency of 2', () => {
    const items = [
      item({ id: '1', status: 'pending' }),
      item({ id: '2', status: 'pending' }),
      item({ id: '3', status: 'pending' }),
    ];
    expect(
      nextItemsToStart(items, { globalPaused: false, maxConcurrent: DEFAULT_MAX_CONCURRENT }),
    ).toEqual(['1', '2']);
  });

  it('does not start when globally paused', () => {
    const items = [item({ id: '1', status: 'pending' })];
    expect(nextItemsToStart(items, { globalPaused: true, maxConcurrent: 2 })).toEqual([]);
  });

  it('accounts for already uploading items', () => {
    const items = [
      item({ id: '1', status: 'uploading' }),
      item({ id: '2', status: 'pending' }),
      item({ id: '3', status: 'pending' }),
    ];
    expect(nextItemsToStart(items, { globalPaused: false, maxConcurrent: 2 })).toEqual(['2']);
  });
});

describe('restoreInterruptedUploads', () => {
  it('demotes uploading items to pending for resume', () => {
    const restored = restoreInterruptedUploads([
      item({ id: '1', status: 'uploading', bytesUploaded: 4 }),
      item({ id: '2', status: 'paused' }),
    ]);
    expect(restored[0].status).toBe('pending');
    expect(restored[0].bytesUploaded).toBe(4);
    expect(restored[1].status).toBe('paused');
  });
});

describe('enqueueFiles', () => {
  it('appends pending items with target path', () => {
    const next = enqueueFiles([], [{ uri: 'file:///x', filename: 'x.jpg', mimeType: 'image/jpeg', size: 3 }], '旅行/京都');
    expect(next).toHaveLength(1);
    expect(next[0].status).toBe('pending');
    expect(next[0].targetAlbumPath).toBe('旅行/京都');
  });
});

describe('markProgress', () => {
  it('moves progress forward', () => {
    const next = markProgress([item({ id: '1', status: 'uploading' })], '1', 4, 10);
    expect(next[0].bytesUploaded).toBe(4);
    expect(next[0].progress).toBe(40);
  });

  it('never moves progress backwards (tus retry emits lower offset)', () => {
    const items = [item({ id: '1', status: 'uploading', bytesUploaded: 8, progress: 80 })];
    const next = markProgress(items, '1', 3, 10);
    expect(next[0].bytesUploaded).toBe(8);
    expect(next[0].progress).toBe(80);
  });

  it('still allows reaching 100%', () => {
    const items = [item({ id: '1', status: 'uploading', bytesUploaded: 8 })];
    const next = markProgress(items, '1', 10, 10);
    expect(next[0].bytesUploaded).toBe(10);
    expect(next[0].progress).toBe(100);
  });
});
