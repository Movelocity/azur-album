import { eq } from 'drizzle-orm';
import { db, systemSettings } from '@/db/index.js';

export const KEYFRAMES_ENABLED_KEY = 'keyframes_enabled';
export const SCAN_CLEANUP_EMPTY_ALBUMS_KEY = 'scan_cleanup_empty_albums';

export interface SystemSettings {
  keyframesEnabled: boolean;
  scanCleanupEmptyAlbums: boolean;
}

async function getBooleanSetting(key: string, defaultValue: boolean): Promise<boolean> {
  const [row] = await db
    .select({ value: systemSettings.value })
    .from(systemSettings)
    .where(eq(systemSettings.key, key))
    .limit(1);

  if (!row) {
    return defaultValue;
  }

  return row.value === true;
}

async function setBooleanSetting(key: string, enabled: boolean): Promise<void> {
  await db
    .insert(systemSettings)
    .values({ key, value: enabled })
    .onConflictDoUpdate({
      target: systemSettings.key,
      set: { value: enabled },
    });
}

export async function getKeyframesEnabled(): Promise<boolean> {
  return getBooleanSetting(KEYFRAMES_ENABLED_KEY, false);
}

export async function getScanCleanupEmptyAlbums(): Promise<boolean> {
  return getBooleanSetting(SCAN_CLEANUP_EMPTY_ALBUMS_KEY, false);
}

export async function getSystemSettings(): Promise<SystemSettings> {
  const [keyframesEnabled, scanCleanupEmptyAlbums] = await Promise.all([
    getKeyframesEnabled(),
    getScanCleanupEmptyAlbums(),
  ]);
  return { keyframesEnabled, scanCleanupEmptyAlbums };
}

export async function updateSystemSettings(
  patch: Partial<SystemSettings>
): Promise<SystemSettings> {
  if (patch.keyframesEnabled !== undefined) {
    await setBooleanSetting(KEYFRAMES_ENABLED_KEY, patch.keyframesEnabled);
  }
  if (patch.scanCleanupEmptyAlbums !== undefined) {
    await setBooleanSetting(SCAN_CLEANUP_EMPTY_ALBUMS_KEY, patch.scanCleanupEmptyAlbums);
  }
  return getSystemSettings();
}
