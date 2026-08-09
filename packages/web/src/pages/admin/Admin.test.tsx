import { describe, it, expect, vi, beforeEach, beforeAll, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { Admin } from './Admin';
import {
  ApiError,
  approveUser,
  deleteUser,
  disableUser,
  enableUser,
  getAdminSystemInfo,
  getStorageStats,
  getUsers,
} from '@/services/api';

vi.mock('@/services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/api')>();
  return {
    ...actual,
    getUsers: vi.fn(),
    getStorageStats: vi.fn(),
    getAdminSystemInfo: vi.fn(),
    triggerScan: vi.fn(),
    getScanJob: vi.fn(),
    approveUser: vi.fn(),
    enableUser: vi.fn(),
    disableUser: vi.fn(),
    deleteUser: vi.fn(),
  };
});

const mockedGetUsers = vi.mocked(getUsers);
const mockedGetStorageStats = vi.mocked(getStorageStats);
const mockedGetAdminSystemInfo = vi.mocked(getAdminSystemInfo);
const mockedApproveUser = vi.mocked(approveUser);
const mockedEnableUser = vi.mocked(enableUser);
const mockedDisableUser = vi.mocked(disableUser);
const mockedDeleteUser = vi.mocked(deleteUser);

const testUsers = [
  {
    id: 'user-1',
    username: 'alice',
    email: null,
    role: 'admin' as const,
    status: 'active' as const,
    rootPath: '/data/users/alice',
    storageQuota: 0,
    createdAt: '2024-01-15T08:00:00Z',
    updatedAt: '2024-01-15T08:00:00Z',
  },
  {
    id: 'user-2',
    username: 'bob',
    email: null,
    role: 'user' as const,
    status: 'pending' as const,
    rootPath: '/data/users/bob',
    storageQuota: 0,
    createdAt: '2024-02-20T10:00:00Z',
    updatedAt: '2024-02-20T10:00:00Z',
  },
];

function createStorageStats() {
  return {
    totalCapacity: 10 * 1024 * 1024 * 1024,
    usedSpace: 2 * 1024 * 1024 * 1024,
    freeSpace: 8 * 1024 * 1024 * 1024,
    assetCount: 120,
    userCount: 2,
    imageCount: 90,
    videoCount: 30,
    byUser: [
      { userId: 'user-1', username: 'alice', totalSize: 1024 * 1024 * 1024, assetCount: 61 },
      { userId: 'user-2', username: 'bob', totalSize: 0, assetCount: 0 },
    ],
    byAlbum: [],
    uploadTrend: [
      { date: '2024-01-01', count: 5, size: 1000000 },
    ],
  };
}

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
  mockedGetUsers.mockResolvedValue(testUsers);
  mockedGetStorageStats.mockResolvedValue(createStorageStats());
  mockedGetAdminSystemInfo.mockResolvedValue({
    dataDir: '/data',
    keyframesEnabled: true,
    scanCleanupEmptyAlbums: false,
  });
  mockedApproveUser.mockResolvedValue({ ...testUsers[1], status: 'active' });
  mockedDisableUser.mockResolvedValue({ ...testUsers[0], status: 'disabled' });
  mockedDeleteUser.mockResolvedValue({ id: 'user-2', username: 'bob' });
});

afterEach(() => {
  cleanup();
});

describe('Admin page', () => {
  it('renders overview stats by default', async () => {
    render(<Admin />);

    expect(screen.getByText('系统管理')).toBeDefined();
    expect(await screen.findByText('2 GB')).toBeDefined();
    expect(screen.getByText('120')).toBeDefined();
    expect(screen.getByText('2024-01-01')).toBeDefined();
  });

  it('shows user management tab with actions', async () => {
    render(<Admin />);

    fireEvent.click(screen.getByRole('tab', { name: /用户管理/i }));

    expect(await screen.findByText('alice')).toBeDefined();
    expect(screen.getByText('bob')).toBeDefined();
    expect(screen.getByText(/1 个用户待审批/i)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: '批准 bob' }));

    await waitFor(() => {
      expect(mockedApproveUser).toHaveBeenCalledWith('user-2');
    });
  });

  it('shows storage path on storage tab', async () => {
    render(<Admin />);

    fireEvent.click(screen.getByRole('tab', { name: /存储与索引/i }));

    expect(await screen.findByText('/data')).toBeDefined();
    expect(screen.getByText(/开始扫描/i)).toBeDefined();
  });

  it('opens delete confirmation from users tab', async () => {
    render(<Admin />);

    fireEvent.click(screen.getByRole('tab', { name: /用户管理/i }));
    await screen.findByText('bob');
    fireEvent.click(screen.getByRole('button', { name: '删除 bob' }));

    expect(await screen.findByText('确认删除用户')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: '删除' }));

    await waitFor(() => {
      expect(mockedDeleteUser).toHaveBeenCalledWith('user-2');
    });
  });

  it('shows backend error when deleting a user fails', async () => {
    mockedDeleteUser.mockRejectedValueOnce(new ApiError('CANNOT_DELETE_SELF', '不能删除当前登录用户'));

    render(<Admin />);

    fireEvent.click(screen.getByRole('tab', { name: /用户管理/i }));
    await screen.findByText('alice');
    fireEvent.click(screen.getByRole('button', { name: '删除 alice' }));
    fireEvent.click(screen.getByRole('button', { name: '删除' }));

    expect(await screen.findByText('不能删除当前登录用户')).toBeDefined();
  });
});
