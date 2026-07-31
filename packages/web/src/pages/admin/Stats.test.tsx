import { describe, it, expect, vi, beforeEach, beforeAll, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { Stats } from './Stats';
import { getStorageStats, type StorageStats } from '@/services/api';

const mockedGetStorageStats = vi.mocked(getStorageStats);

vi.mock('@/services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/api')>();
  return {
    ...actual,
    getStorageStats: vi.fn(),
  };
});

const testStats: StorageStats = {
  totalCapacity: 10 * 1024 * 1024 * 1024,
  usedSpace: 2 * 1024 * 1024 * 1024,
  freeSpace: 8 * 1024 * 1024 * 1024,
  assetCount: 120,
  userCount: 5,
  imageCount: 90,
  videoCount: 30,
  byUser: [
    { userId: 'u1', username: 'alice', totalSize: 1024 * 1024 * 1024, assetCount: 61 },
    { userId: 'u2', username: 'bob', totalSize: 512 * 1024 * 1024, assetCount: 32 },
    { userId: 'u3', username: 'carol', totalSize: 256 * 1024 * 1024, assetCount: 27 },
  ],
  byAlbum: [],
  uploadTrend: [
    { date: '2024-01-01', count: 5, size: 1000000 },
    { date: '2024-01-02', count: 3, size: 500000 },
  ],
};

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

beforeEach(() => {
  vi.clearAllMocks();
  mockedGetStorageStats.mockResolvedValue(testStats);
});

afterEach(() => {
  cleanup();
});

describe('Stats page', () => {
  it('renders storage overview cards', async () => {
    render(<Stats />);

    expect(await screen.findByText('2 GB')).toBeDefined();
    expect(screen.getByText('120')).toBeDefined();
    expect(screen.getByText('90')).toBeDefined();
    expect(screen.getByText('30')).toBeDefined();
    expect(screen.getByText('3')).toBeDefined();
  });

  it('renders top users sorted by storage', async () => {
    render(<Stats />);

    await waitFor(() => {
      expect(mockedGetStorageStats).toHaveBeenCalledTimes(1);
    });

    expect(screen.getByText('alice')).toBeDefined();
    expect(screen.getByText('bob')).toBeDefined();
    expect(screen.getByText('carol')).toBeDefined();
  });

  it('renders upload trend table', async () => {
    render(<Stats />);

    await waitFor(() => {
      expect(mockedGetStorageStats).toHaveBeenCalledTimes(1);
    });

    expect(screen.getByText('2024-01-01')).toBeDefined();
    expect(screen.getByText('2024-01-02')).toBeDefined();
  });
});
