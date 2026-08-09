import * as FileSystem from 'expo-file-system/legacy';
import type { LocalMediaFile } from '@/upload/queueLogic';

const UPLOAD_DIR = `${FileSystem.documentDirectory ?? ''}uploads/`;

async function ensureUploadDir(): Promise<string> {
  const info = await FileSystem.getInfoAsync(UPLOAD_DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(UPLOAD_DIR, { intermediates: true });
  }
  return UPLOAD_DIR;
}

function sanitizeName(name: string): string {
  return name.replace(/[^\w.\-()\u4e00-\u9fff]+/g, '_') || `file-${Date.now()}`;
}

export async function copyToSandbox(input: {
  uri: string;
  filename?: string | null;
  mimeType?: string | null;
  size?: number | null;
}): Promise<LocalMediaFile> {
  const dir = await ensureUploadDir();
  const filename = sanitizeName(input.filename || `media-${Date.now()}`);
  const dest = `${dir}${Date.now()}-${filename}`;
  await FileSystem.copyAsync({ from: input.uri, to: dest });
  const info = await FileSystem.getInfoAsync(dest);
  const size =
    info.exists && 'size' in info && typeof info.size === 'number'
      ? info.size
      : input.size ?? 0;
  return {
    uri: dest,
    filename,
    mimeType: input.mimeType || 'application/octet-stream',
    size,
  };
}

export async function copyManyToSandbox(
  inputs: Array<{
    uri: string;
    filename?: string | null;
    mimeType?: string | null;
    size?: number | null;
  }>,
): Promise<{ files: LocalMediaFile[]; errors: string[] }> {
  const files: LocalMediaFile[] = [];
  const errors: string[] = [];
  for (const input of inputs) {
    try {
      files.push(await copyToSandbox(input));
    } catch (err) {
      errors.push(
        `${input.filename ?? input.uri}: ${err instanceof Error ? err.message : 'copy failed'}`,
      );
    }
  }
  return { files, errors };
}
