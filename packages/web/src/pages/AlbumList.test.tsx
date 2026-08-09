import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AlbumList } from './AlbumList';
import { apiRequest, updateAlbum, deleteAlbum, listCoverTemplates, type Album, type Asset } from '@/services/api';

vi.mock('@/services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/api')>();
  return {
    ...actual,
    apiRequest: vi.fn(),
    updateAlbum: vi.fn(),
    deleteAlbum: vi.fn(),
    listCoverTemplates: vi.fn(),
  };
});

const mockedApiRequest = vi.mocked(apiRequest);
const mockedUpdateAlbum = vi.mocked(updateAlbum);
const mockedDeleteAlbum = vi.mocked(deleteAlbum);
const mockedListCoverTemplates = vi.mocked(listCoverTemplates);

function renderPage() {
  return render(
    <MemoryRouter>
      <AlbumList />
    </MemoryRouter>
  );
}

function makeAlbum(overrides: Partial<Album> = {}): Album {
  return {
    id: 'album-1',
    name: '旅行',
    relativePath: '旅行',
    coverAssetId: null,
    coverUrl: null,
    createdAt: '2026-07-30T00:00:00Z',
    assetCount: 3,
    ...overrides,
  };
}

function makeAsset(overrides: Partial<Asset> = {}): Asset {
  return {
    id: 'asset-1',
    filename: 'photo.jpg',
    mimeType: 'image/jpeg',
    relativePath: '旅行/photo.jpg',
    fileSize: 1024,
    albumId: 'album-1',
    createdAt: '2026-07-30T00:00:00Z',
    ...overrides,
  };
}

describe('AlbumList actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('renames an album and refreshes the list', async () => {
    mockedApiRequest.mockResolvedValue([makeAlbum()]);
    renderPage();

    await waitFor(() => expect(screen.queryByRole('heading', { name: '旅行' })).not.toBeNull());

    fireEvent.click(screen.getByLabelText('旅行 操作'));
    fireEvent.click(screen.getByText('重命名'));

    const input = screen.getByLabelText('相册名称');
    fireEvent.change(input, { target: { value: '旅行 2024' } });

    mockedUpdateAlbum.mockResolvedValue(makeAlbum({ name: '旅行 2024', relativePath: '旅行 2024' }));
    mockedApiRequest.mockResolvedValue([makeAlbum({ name: '旅行 2024', relativePath: '旅行 2024' })]);

    fireEvent.click(screen.getByText('保存'));

    await waitFor(() => expect(mockedUpdateAlbum).toHaveBeenCalledWith('album-1', { name: '旅行 2024' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: '旅行 2024' })).not.toBeNull());
    expect(screen.queryByRole('heading', { name: '旅行' })).toBeNull();
  });

  it('deletes an album after confirming the warning dialog', async () => {
    mockedApiRequest.mockResolvedValue([makeAlbum()]);
    renderPage();

    await waitFor(() => expect(screen.queryByRole('heading', { name: '旅行' })).not.toBeNull());

    fireEvent.click(screen.getByLabelText('旅行 操作'));
    fireEvent.click(screen.getByText('删除'));

    expect(screen.queryByText('确认删除相册')).not.toBeNull();
    expect(
      screen.queryByText('相册内资源将变为未分类/孤儿资源，此操作无法撤销。')
    ).not.toBeNull();

    mockedDeleteAlbum.mockResolvedValue({ id: 'album-1' });
    mockedApiRequest.mockResolvedValue([]);

    fireEvent.click(screen.getByRole('button', { name: '删除' }));

    await waitFor(() => expect(mockedDeleteAlbum).toHaveBeenCalledWith('album-1'));
    await waitFor(() => expect(screen.queryByText('还没有相册')).not.toBeNull());
  });

  it('sets a cover asset for an album', async () => {
    mockedApiRequest.mockResolvedValue([makeAlbum()]);
    renderPage();

    await waitFor(() => expect(screen.queryByRole('heading', { name: '旅行' })).not.toBeNull());

    mockedApiRequest.mockResolvedValue([makeAsset({ id: 'asset-1', filename: 'a.jpg' })]);
    mockedListCoverTemplates.mockResolvedValue([]);

    fireEvent.click(screen.getByLabelText('旅行 操作'));
    fireEvent.click(screen.getByText('设置封面'));

    await waitFor(() => expect(screen.getByAltText('a.jpg')).not.toBeNull());
    fireEvent.click(screen.getByAltText('a.jpg'));

    mockedUpdateAlbum.mockResolvedValue(makeAlbum({ coverAssetId: 'asset-1' }));
    mockedApiRequest.mockResolvedValue([makeAlbum({ coverAssetId: 'asset-1', coverUrl: '/api/albums/album-1/cover' })]);

    fireEvent.click(screen.getByRole('button', { name: '设为封面' }));

    await waitFor(() =>
      expect(mockedUpdateAlbum).toHaveBeenCalledWith('album-1', { coverAssetId: 'asset-1' })
    );
  });
});
