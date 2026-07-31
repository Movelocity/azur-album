import { describe, it, expect, vi, beforeEach, beforeAll, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { Tags } from './Tags';
import {
  ApiError,
  createTag,
  deleteTag,
  getAssetsByTag,
  getTags,
  updateTag,
} from '@/services/api';

const mockedNavigate = vi.fn();

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  return {
    ...actual,
    useNavigate: () => mockedNavigate,
  };
});

vi.mock('@/services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/api')>();
  return {
    ...actual,
    getTags: vi.fn(),
    getAssetsByTag: vi.fn(),
    createTag: vi.fn(),
    updateTag: vi.fn(),
    deleteTag: vi.fn(),
  };
});

const mockedGetTags = vi.mocked(getTags);
const mockedGetAssetsByTag = vi.mocked(getAssetsByTag);
const mockedCreateTag = vi.mocked(createTag);
const mockedUpdateTag = vi.mocked(updateTag);
const mockedDeleteTag = vi.mocked(deleteTag);

const testTags = [
  { id: 'tag-1', name: '旅行', color: '#ef4444', assetCount: 2 },
  { id: 'tag-2', name: '美食', color: '#3b82f6', assetCount: 0 },
];

const testAssets = [
  {
    id: 'img-1',
    filename: 'image.jpg',
    mimeType: 'image/jpeg',
    fileSize: 1000,
    albumId: 'album-1',
    relativePath: 'travel/image.jpg',
    createdAt: '2024-01-01T00:00:00Z',
  },
  {
    id: 'vid-1',
    filename: 'video.mp4',
    mimeType: 'video/mp4',
    fileSize: 2000,
    albumId: 'album-1',
    relativePath: 'travel/video.mp4',
    createdAt: '2024-01-01T00:00:00Z',
  },
];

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
  mockedGetTags.mockResolvedValue(testTags);
  mockedGetAssetsByTag.mockResolvedValue({
    items: testAssets,
    total: testAssets.length,
    page: 1,
    limit: 50,
  });
  mockedCreateTag.mockResolvedValue({ id: 'tag-new', name: '新标签', color: '#ef4444' });
  mockedUpdateTag.mockResolvedValue({ id: 'tag-1', name: '旅行', color: '#ef4444' });
  mockedDeleteTag.mockResolvedValue({ id: 'tag-1' });
});

afterEach(() => {
  cleanup();
});

describe('Tags page', () => {
  it('renders tag list and opens detail dialog on click', async () => {
    render(<Tags />);

    expect(await screen.findByText('旅行')).toBeDefined();
    expect(screen.getByText('美食')).toBeDefined();

    fireEvent.click(screen.getByText('旅行'));

    await waitFor(() => {
      expect(mockedGetAssetsByTag).toHaveBeenCalledWith('tag-1');
    });

    expect(await screen.findByText('image.jpg')).toBeDefined();
    expect(screen.getByText('video.mp4')).toBeDefined();
  });

  it('opens lightbox for images and navigates to VideoDetail for videos', async () => {
    render(<Tags />);

    fireEvent.click(await screen.findByText('旅行'));
    expect(await screen.findByText('image.jpg')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /image\.jpg/i }));
    expect(screen.getByRole('button', { name: 'close' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'close' }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'close' })).toBeNull();
    });

    fireEvent.click(screen.getByRole('button', { name: /video\.mp4/i }));
    await waitFor(() => {
      expect(mockedNavigate).toHaveBeenCalledWith('/albums/album-1/video/vid-1');
    });
    expect(screen.queryByRole('button', { name: 'close' })).toBeNull();
  });

  it('renders color picker as a radio group', async () => {
    render(<Tags />);

    fireEvent.click(await screen.findByRole('button', { name: '新建标签' }));

    const radios = await screen.findAllByRole('radio');
    expect(radios.length).toBe(12);

    const checked = radios.filter((radio) => radio.getAttribute('aria-checked') === 'true');
    expect(checked.length).toBe(1);
  });

  it('shows backend error message when saving a tag fails', async () => {
    mockedCreateTag.mockRejectedValueOnce(new ApiError('TAG_EXISTS', '标签名称已存在'));

    render(<Tags />);

    fireEvent.click(await screen.findByRole('button', { name: '新建标签' }));
    fireEvent.change(screen.getByLabelText('标签名称'), { target: { value: '重复名称' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    expect(await screen.findByText('标签名称已存在')).toBeDefined();
    expect(mockedCreateTag).toHaveBeenCalledWith({ name: '重复名称', color: expect.any(String) });
  });

  it('shows backend error message when deleting a tag fails', async () => {
    mockedDeleteTag.mockRejectedValueOnce(new ApiError('TAG_IN_USE', '标签正在被使用'));

    render(<Tags />);

    await screen.findByText('旅行');
    fireEvent.click(screen.getByRole('button', { name: '删除 旅行' }));
    fireEvent.click(screen.getByRole('button', { name: '删除' }));

    expect(await screen.findByText('标签正在被使用')).toBeDefined();
    expect(mockedDeleteTag).toHaveBeenCalledWith('tag-1');
  });
});
