import { loadPendingShareJson, savePendingShareJson } from '@/session/storage';
import type { LocalMediaFile } from '@/upload/queueLogic';

export interface PendingShareBatch {
  files: LocalMediaFile[];
  errors: string[];
  createdAt: number;
}

export async function savePendingShare(batch: PendingShareBatch): Promise<void> {
  await savePendingShareJson(JSON.stringify(batch));
}

export async function loadPendingShare(): Promise<PendingShareBatch | null> {
  const raw = await loadPendingShareJson();
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PendingShareBatch;
  } catch {
    return null;
  }
}

export async function clearPendingShare(): Promise<void> {
  await savePendingShareJson(null);
}
