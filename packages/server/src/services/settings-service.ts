import { eq } from 'drizzle-orm';
import { db, systemSettings } from '@/db/index.js';

export const KEYFRAMES_ENABLED_KEY = 'keyframes_enabled';

export interface SystemSettings {
  keyframesEnabled: boolean;
}

export async function getKeyframesEnabled(): Promise<boolean> {
  const [row] = await db
    .select({ value: systemSettings.value })
    .from(systemSettings)
    .where(eq(systemSettings.key, KEYFRAMES_ENABLED_KEY))
    .limit(1);

  if (!row) {
    return false;
  }

  return row.value === true;
}

export async function getSystemSettings(): Promise<SystemSettings> {
  return { keyframesEnabled: await getKeyframesEnabled() };
}

export async function setKeyframesEnabled(enabled: boolean): Promise<SystemSettings> {
  await db
    .insert(systemSettings)
    .values({ key: KEYFRAMES_ENABLED_KEY, value: enabled })
    .onConflictDoUpdate({
      target: systemSettings.key,
      set: { value: enabled },
    });

  return { keyframesEnabled: enabled };
}
