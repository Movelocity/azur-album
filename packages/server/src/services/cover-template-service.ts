import { eq } from 'drizzle-orm';
import { db, coverTemplates, type CoverSlot } from '@/db/index.js';

export class CoverTemplateValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CoverTemplateValidationError';
  }
}

const MIN_GRID = 2;
const MAX_GRID = 12;
const MAX_SLOTS = 12;
const MAX_NAME_LEN = 64;

export function validateCoverSlots(gridSize: number, slots: CoverSlot[]): void {
  if (!Number.isInteger(gridSize) || gridSize < MIN_GRID || gridSize > MAX_GRID) {
    throw new CoverTemplateValidationError(
      `gridSize must be an integer between ${MIN_GRID} and ${MAX_GRID}`
    );
  }
  if (!Array.isArray(slots) || slots.length === 0) {
    throw new CoverTemplateValidationError('At least one slot is required');
  }
  if (slots.length > MAX_SLOTS) {
    throw new CoverTemplateValidationError(`At most ${MAX_SLOTS} slots allowed`);
  }

  for (const [i, slot] of slots.entries()) {
    if (
      !Number.isInteger(slot.x) ||
      !Number.isInteger(slot.y) ||
      !Number.isInteger(slot.w) ||
      !Number.isInteger(slot.h)
    ) {
      throw new CoverTemplateValidationError(`Slot ${i + 1} must use integer coordinates`);
    }
    if (slot.w < 1 || slot.h < 1) {
      throw new CoverTemplateValidationError(`Slot ${i + 1} must have positive size`);
    }
    if (slot.x < 0 || slot.y < 0 || slot.x + slot.w > gridSize || slot.y + slot.h > gridSize) {
      throw new CoverTemplateValidationError(`Slot ${i + 1} is outside the ${gridSize}×${gridSize} grid`);
    }
  }

  // Disallow overlapping slots so each image maps to a clear region.
  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      const a = slots[i];
      const b = slots[j];
      const overlapX = a.x < b.x + b.w && a.x + a.w > b.x;
      const overlapY = a.y < b.y + b.h && a.y + a.h > b.y;
      if (overlapX && overlapY) {
        throw new CoverTemplateValidationError(`Slots ${i + 1} and ${j + 1} overlap`);
      }
    }
  }
}

function normalizeName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new CoverTemplateValidationError('Template name is required');
  }
  if (trimmed.length > MAX_NAME_LEN) {
    throw new CoverTemplateValidationError(`Name must be at most ${MAX_NAME_LEN} characters`);
  }
  return trimmed;
}

export async function listCoverTemplates() {
  return db.select().from(coverTemplates).orderBy(coverTemplates.createdAt);
}

export async function getCoverTemplate(id: string) {
  const [row] = await db.select().from(coverTemplates).where(eq(coverTemplates.id, id)).limit(1);
  return row ?? null;
}

export async function createCoverTemplate(input: {
  name: string;
  gridSize?: number;
  slots: CoverSlot[];
}) {
  const name = normalizeName(input.name);
  const gridSize = input.gridSize ?? 6;
  validateCoverSlots(gridSize, input.slots);

  const [row] = await db
    .insert(coverTemplates)
    .values({ name, gridSize, slots: input.slots })
    .returning();
  return row;
}

export async function updateCoverTemplate(
  id: string,
  input: { name?: string; gridSize?: number; slots?: CoverSlot[] }
) {
  const existing = await getCoverTemplate(id);
  if (!existing) {
    return null;
  }

  const name = input.name !== undefined ? normalizeName(input.name) : existing.name;
  const gridSize = input.gridSize ?? existing.gridSize;
  const slots = input.slots ?? existing.slots;
  validateCoverSlots(gridSize, slots);

  const [row] = await db
    .update(coverTemplates)
    .set({ name, gridSize, slots })
    .where(eq(coverTemplates.id, id))
    .returning();
  return row ?? null;
}

export async function deleteCoverTemplate(id: string): Promise<{ id: string } | null> {
  const [row] = await db
    .delete(coverTemplates)
    .where(eq(coverTemplates.id, id))
    .returning({ id: coverTemplates.id });
  return row ?? null;
}
