import { describe, it, expect, vi, beforeEach, beforeAll, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { Users } from './Users';
import {
  ApiError,
  approveUser,
  deleteUser,
  disableUser,
  enableUser,
  getStorageStats,
  getUsers,
} from '@/services/api';

vi.mock('@/services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/api')>();
  return {
    ...actual,
    getUsers: vi.fn(),
    getStorageStats: vi.fn(),
    approveUser: vi.fn(),
    enableUser: vi.fn(),
    disableUser: vi.fn(),
    deleteUser: vi.fn(),
  };
});

const mockedGetUsers = vi.mocked(getUsers);
const mockedGetStorageStats = vi.mocked(getStorageStats);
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
  {
    id: 'user-3',
    username: 'charlie',
    email: null,
    role: 'user' as const,
    status: 'disabled' as const,
    rootPath: '/data/users/charlie',
    storageQuota: 0,
    createdAt: '2024-03-10T12:00:00Z',
    updatedAt: '2024-03-10T12:00:00Z',
  },
];

function createStorageStats() {
  return {
    totalCapacity: 0,
    usedSpace: 3072,
    freeSpace: 0,
    assetCount: 3,
    userCount: 3,
    imageCount: 0,
    videoCount: 0,
    byUser: [
      { userId: 'user-1', username: 'alice', totalSize: 1024, assetCount: 1 },
      { userId: 'user-2', username: 'bob', totalSize: 0, assetCount: 0 },
      { userId: 'user-3', username: 'charlie', totalSize: 2048, assetCount: 2 },
    ],
    byAlbum: [],
    uploadTrend: [],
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
  mockedApproveUser.mockResolvedValue({ ...testUsers[1], status: 'active' });
  mockedEnableUser.mockResolvedValue({ ...testUsers[2], status: 'active' });
  mockedDisableUser.mockResolvedValue({ ...testUsers[0], status: 'disabled' });
  mockedDeleteUser.mockResolvedValue({ id: 'user-3', username: 'charlie' });
});

afterEach(() => {
  cleanup();
});

describe('Users page', () => {
  it('renders user list with status, role, registration time and storage usage', async () => {
    render(<Users />);

    expect(await screen.findByText('alice')).toBeDefined();
    expect(screen.getByText('bob')).toBeDefined();
    expect(screen.getByText('charlie')).toBeDefined();
    expect(screen.getByText('管理员')).toBeDefined();
    expect(screen.getAllByText('普通用户').length).toBe(2);
    expect(screen.getByText('正常')).toBeDefined();
    expect(screen.getByText('待审批')).toBeDefined();
    expect(screen.getByText('已禁用')).toBeDefined();
    expect(screen.getByText('2024年1月15日')).toBeDefined();
    expect(screen.getByText('1 KB')).toBeDefined();
    expect(screen.getByText('2 KB')).toBeDefined();
  });

  it('approves a pending user', async () => {
    render(<Users />);

    await screen.findByText('bob');
    fireEvent.click(screen.getByRole('button', { name: '批准 bob' }));

    await waitFor(() => {
      expect(mockedApproveUser).toHaveBeenCalledWith('user-2');
    });
  });

  it('disables an active user', async () => {
    render(<Users />);

    await screen.findByText('alice');
    fireEvent.click(screen.getByRole('button', { name: '禁用 alice' }));

    await waitFor(() => {
      expect(mockedDisableUser).toHaveBeenCalledWith('user-1');
    });
  });

  it('enables a disabled user', async () => {
    render(<Users />);

    await screen.findByText('charlie');
    fireEvent.click(screen.getByRole('button', { name: '启用 charlie' }));

    await waitFor(() => {
      expect(mockedEnableUser).toHaveBeenCalledWith('user-3');
    });
  });

  it('opens a confirmation dialog before deleting a user', async () => {
    render(<Users />);

    await screen.findByText('charlie');
    fireEvent.click(screen.getByRole('button', { name: '删除 charlie' }));

    expect(await screen.findByText('确认删除用户')).toBeDefined();
    expect(screen.getByText(/物理删除该用户的所有相册和资源/i)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: '删除' }));

    await waitFor(() => {
      expect(mockedDeleteUser).toHaveBeenCalledWith('user-3');
    });
  });

  it('shows backend error message when deleting a user fails', async () => {
    mockedDeleteUser.mockRejectedValueOnce(new ApiError('CANNOT_DELETE_SELF', '不能删除当前登录用户'));

    render(<Users />);

    await screen.findByText('alice');
    fireEvent.click(screen.getByRole('button', { name: '删除 alice' }));

    expect(await screen.findByText('确认删除用户')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: '删除' }));

    expect(await screen.findByText('不能删除当前登录用户')).toBeDefined();
    expect(mockedDeleteUser).toHaveBeenCalledWith('user-1');
  });
});
