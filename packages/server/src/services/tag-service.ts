import { eq, and, inArray, count, getTableColumns } from 'drizzle-orm';
import { db, tags, assets, assetTags } from '@/db/index.js';

export async function listTags(
  ownerId: string
): Promise<Array<typeof tags.$inferSelect>> {
  return db.select().from(tags).where(eq(tags.ownerId, ownerId));
}

export async function listTagsWithCounts(
  ownerId: string
): Promise<Array<typeof tags.$inferSelect & { assetCount: number }>> {
  const rows = await db
    .select({
      ...getTableColumns(tags),
      assetCount: count(assetTags.assetId),
    })
    .from(tags)
    .leftJoin(assetTags, eq(tags.id, assetTags.tagId))
    .where(eq(tags.ownerId, ownerId))
    .groupBy(tags.id);

  return rows.map((row) => ({
    ...row,
    assetCount: Number(row.assetCount),
  }));
}

export async function createTag(
  ownerId: string,
  data: { name: string; color?: string | null }
): Promise<typeof tags.$inferSelect> {
  const normalizedName = data.name.trim();
  if (!normalizedName || normalizedName.length > 127) {
    throw new Error('Invalid tag name');
  }

  const existing = await db
    .select({ id: tags.id })
    .from(tags)
    .where(and(eq(tags.ownerId, ownerId), eq(tags.name, normalizedName)))
    .limit(1);
  if (existing.length > 0) {
    throw new Error('Tag name already exists');
  }

  const [tag] = await db
    .insert(tags)
    .values({
      ownerId,
      name: normalizedName,
      color: data.color ?? null,
    })
    .returning();

  return tag;
}

export async function updateTag(
  ownerId: string,
  id: string,
  data: { name?: string; color?: string | null }
): Promise<typeof tags.$inferSelect | null> {
  const [existing] = await db
    .select()
    .from(tags)
    .where(and(eq(tags.id, id), eq(tags.ownerId, ownerId)))
    .limit(1);
  if (!existing) {
    return null;
  }

  let name = existing.name;
  if (data.name !== undefined) {
    const normalizedName = data.name.trim();
    if (!normalizedName || normalizedName.length > 127) {
      throw new Error('Invalid tag name');
    }
    name = normalizedName;

    const duplicate = await db
      .select({ id: tags.id })
      .from(tags)
      .where(
        and(
          eq(tags.ownerId, ownerId),
          eq(tags.name, normalizedName),
          // Exclude self
        )
      )
      .limit(1);
    if (duplicate.length > 0 && duplicate[0].id !== id) {
      throw new Error('Tag name already exists');
    }
  }

  const [updated] = await db
    .update(tags)
    .set({
      name,
      color: data.color !== undefined ? data.color : existing.color,
    })
    .where(eq(tags.id, id))
    .returning();

  return updated;
}

export async function deleteTag(
  ownerId: string,
  id: string
): Promise<{ id: string } | null> {
  const [existing] = await db
    .select()
    .from(tags)
    .where(and(eq(tags.id, id), eq(tags.ownerId, ownerId)))
    .limit(1);
  if (!existing) {
    return null;
  }

  // better-sqlite3 requires a sync transaction callback (no async/Promise).
  db.transaction((tx) => {
    tx.delete(assetTags).where(eq(assetTags.tagId, id)).run();
    tx.delete(tags).where(eq(tags.id, id)).run();
  });

  return { id };
}

export async function updateAssetTags(
  ownerId: string,
  assetId: string,
  data: { add?: string[]; remove?: string[] }
): Promise<typeof assets.$inferSelect | null> {
  const [asset] = await db
    .select()
    .from(assets)
    .where(and(eq(assets.id, assetId), eq(assets.ownerId, ownerId)))
    .limit(1);
  if (!asset) {
    return null;
  }

  const addIds = (data.add ?? []).filter(Boolean);
  const removeIds = (data.remove ?? []).filter(Boolean);

  // better-sqlite3 requires a sync transaction callback (no async/Promise).
  db.transaction((tx) => {
    if (removeIds.length > 0) {
      tx.delete(assetTags)
        .where(
          and(
            eq(assetTags.assetId, assetId),
            inArray(assetTags.tagId, removeIds)
          )
        )
        .run();
    }

    if (addIds.length > 0) {
      // Verify all added tags belong to the owner
      const ownerTags = tx
        .select({ id: tags.id })
        .from(tags)
        .where(and(eq(tags.ownerId, ownerId), inArray(tags.id, addIds)))
        .all();
      const validTagIds = new Set(ownerTags.map((t) => t.id));

      const values = addIds
        .filter((tagId) => validTagIds.has(tagId))
        .map((tagId) => ({ assetId, tagId }));

      if (values.length > 0) {
        tx.insert(assetTags).values(values).onConflictDoNothing().run();
      }
    }
  });

  return asset;
}
