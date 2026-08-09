import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import zlib from 'node:zlib';
import { eq } from 'drizzle-orm';
import { db, assets, users, albums } from '@/db/index.js';
import {
  buildAlbumPath,
  AlbumNotFoundError,
  getAlbumAccess,
} from './album-service.js';

interface ZipEntryPrep {
  filePath: string;
  name: string;
  mtime: Date;
}

interface ZipCentralEntry {
  name: string;
  size: number;
  crc: number;
  mtime: Date;
  offset: number;
}

function sanitizeFilename(name: string): string {
  // Remove path separators and control characters so entries cannot escape
  // the archive root, then collapse repeated unsafe replacements.
  const safe = name
    .replace(/[\\/\0\x01-\x1f\x7f]+/g, '_')
    .replace(/_{2,}/g, '_')
    .trim();
  return safe.length > 0 ? safe : 'file';
}

function dateToDos(date: Date): { time: number; date: number } {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = seconds | (minutes << 5) | (hours << 11);
  const dosDate = day | (month << 5) | ((year - 1980) << 9);
  return { time: dosTime, date: dosDate };
}

/**
 * Local header with bit 3 (data descriptor) so CRC/size can follow the payload.
 * Avoids a full pre-read of every file before the first zip byte is sent.
 */
function createLocalFileHeader(name: string, mtime: Date): Buffer {
  const nameBuf = Buffer.from(name, 'utf8');
  const { time, date } = dateToDos(mtime);
  const buf = Buffer.alloc(30 + nameBuf.length);

  buf.writeUInt32LE(0x04034b50, 0); // local file header signature
  buf.writeUInt16LE(20, 4); // version needed to extract (2.0)
  // UTF-8 filenames (0x0800) + data descriptor (0x0008)
  buf.writeUInt16LE(0x0808, 6);
  buf.writeUInt16LE(0, 8); // compression method: stored (no compression)
  buf.writeUInt16LE(time, 10);
  buf.writeUInt16LE(date, 12);
  buf.writeUInt32LE(0, 14); // crc — in data descriptor
  buf.writeUInt32LE(0, 18); // compressed size — in data descriptor
  buf.writeUInt32LE(0, 22); // uncompressed size — in data descriptor
  buf.writeUInt16LE(nameBuf.length, 26);
  buf.writeUInt16LE(0, 28); // extra field length
  nameBuf.copy(buf, 30);

  return buf;
}

function createDataDescriptor(crc: number, size: number): Buffer {
  const buf = Buffer.alloc(16);
  buf.writeUInt32LE(0x08074b50, 0); // data descriptor signature
  buf.writeUInt32LE(crc >>> 0, 4);
  buf.writeUInt32LE(size >>> 0, 8); // compressed size
  buf.writeUInt32LE(size >>> 0, 12); // uncompressed size
  return buf;
}

function createCentralDirectoryRecord(entry: ZipCentralEntry): Buffer {
  const nameBuf = Buffer.from(entry.name, 'utf8');
  const { time, date } = dateToDos(entry.mtime);
  const buf = Buffer.alloc(46 + nameBuf.length);

  buf.writeUInt32LE(0x02014b50, 0); // central directory signature
  buf.writeUInt16LE(0x0314, 4); // version made by (UNIX, v2.0)
  buf.writeUInt16LE(20, 6); // version needed to extract
  buf.writeUInt16LE(0x0808, 8); // UTF-8 + data descriptor
  buf.writeUInt16LE(0, 10); // compression method: stored
  buf.writeUInt16LE(time, 12);
  buf.writeUInt16LE(date, 14);
  buf.writeUInt32LE(entry.crc >>> 0, 16);
  buf.writeUInt32LE(entry.size >>> 0, 20); // compressed size
  buf.writeUInt32LE(entry.size >>> 0, 24); // uncompressed size
  buf.writeUInt16LE(nameBuf.length, 28);
  buf.writeUInt16LE(0, 30); // extra field length
  buf.writeUInt16LE(0, 32); // comment length
  buf.writeUInt16LE(0, 34); // disk number start
  buf.writeUInt16LE(0, 36); // internal file attributes
  buf.writeUInt32LE(0x81a40000, 38); // external file attributes (regular file, -rw-r--r--)
  buf.writeUInt32LE(entry.offset >>> 0, 42); // relative offset of local header
  nameBuf.copy(buf, 46);

  return buf;
}

function createEndOfCentralDirectoryRecord(
  entryCount: number,
  centralDirectorySize: number,
  centralDirectoryOffset: number
): Buffer {
  const buf = Buffer.alloc(22);

  buf.writeUInt32LE(0x06054b50, 0); // end of central directory signature
  buf.writeUInt16LE(0, 4); // number of this disk
  buf.writeUInt16LE(0, 6); // disk with central directory
  buf.writeUInt16LE(entryCount, 8); // entries on this disk
  buf.writeUInt16LE(entryCount, 10); // total entries
  buf.writeUInt32LE(centralDirectorySize >>> 0, 12);
  buf.writeUInt32LE(centralDirectoryOffset >>> 0, 16);
  buf.writeUInt16LE(0, 20); // comment length

  return buf;
}

async function prepareZipEntries(
  username: string,
  assetRows: (typeof assets.$inferSelect)[]
): Promise<ZipEntryPrep[]> {
  const entries: ZipEntryPrep[] = [];

  for (const asset of assetRows) {
    const filePath = buildAlbumPath({ username }, asset.relativePath);
    // Confirm the file exists before including it; skip missing paths.
    try {
      await fs.access(filePath);
    } catch {
      continue;
    }

    entries.push({
      filePath,
      name: sanitizeFilename(asset.filename),
      mtime: asset.fileMtime,
    });
  }

  return entries;
}

async function* generateZip(
  entries: ZipEntryPrep[]
): AsyncGenerator<Buffer, void, unknown> {
  let offset = 0;
  const centralDirectory: ZipCentralEntry[] = [];

  for (const entry of entries) {
    const header = createLocalFileHeader(entry.name, entry.mtime);
    const localHeaderOffset = offset;
    yield header;
    offset += header.length;

    let crc = 0;
    let size = 0;
    for await (const chunk of createReadStream(entry.filePath)) {
      const buf = chunk as Buffer;
      crc = zlib.crc32(buf, crc);
      size += buf.length;
      yield buf;
    }
    offset += size;

    const descriptor = createDataDescriptor(crc, size);
    yield descriptor;
    offset += descriptor.length;

    centralDirectory.push({
      name: entry.name,
      size,
      crc: crc >>> 0,
      mtime: entry.mtime,
      offset: localHeaderOffset,
    });
  }

  const centralDirectoryOffset = offset;
  let centralDirectorySize = 0;

  for (const entry of centralDirectory) {
    const record = createCentralDirectoryRecord(entry);
    yield record;
    centralDirectorySize += record.length;
  }

  yield createEndOfCentralDirectoryRecord(
    centralDirectory.length,
    centralDirectorySize,
    centralDirectoryOffset
  );
}

export async function createAlbumZipStream(
  userId: string,
  albumId: string
): Promise<{ filename: string; stream: Readable }> {
  const access = await getAlbumAccess(userId, albumId);
  if (!access) {
    throw new AlbumNotFoundError();
  }

  const [album] = await db
    .select({
      id: albums.id,
      name: albums.name,
      ownerId: albums.ownerId,
    })
    .from(albums)
    .where(eq(albums.id, albumId))
    .limit(1);

  if (!album) {
    throw new AlbumNotFoundError();
  }

  const [owner] = await db
    .select({ username: users.username })
    .from(users)
    .where(eq(users.id, album.ownerId))
    .limit(1);

  if (!owner) {
    throw new Error('Owner not found');
  }

  const assetRows = await db.select().from(assets).where(eq(assets.albumId, albumId));

  const entries = await prepareZipEntries(owner.username, assetRows);
  const sanitizedAlbumName = sanitizeFilename(album.name);
  const filename = `${sanitizedAlbumName}.zip`;

  return {
    filename,
    stream: Readable.from(generateZip(entries)),
  };
}
