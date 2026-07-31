import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import zlib from 'node:zlib';
import { eq, and } from 'drizzle-orm';
import { db, albums, assets, users } from '@/db/index.js';
import { buildAlbumPath, AlbumNotFoundError } from './album-service.js';

interface ZipEntryInput {
  filePath: string;
  name: string;
  size: number;
  crc: number;
  mtime: Date;
}

interface ZipEntry extends ZipEntryInput {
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

function createLocalFileHeader(
  name: string,
  crc: number,
  size: number,
  mtime: Date
): Buffer {
  const nameBuf = Buffer.from(name, 'utf8');
  const { time, date } = dateToDos(mtime);
  const buf = Buffer.alloc(30 + nameBuf.length);

  buf.writeUInt32LE(0x04034b50, 0); // local file header signature
  buf.writeUInt16LE(20, 4); // version needed to extract (2.0)
  buf.writeUInt16LE(0x0800, 6); // general purpose bit flag: UTF-8 filename
  buf.writeUInt16LE(0, 8); // compression method: stored (no compression)
  buf.writeUInt16LE(time, 10);
  buf.writeUInt16LE(date, 12);
  buf.writeUInt32LE(crc >>> 0, 14);
  buf.writeUInt32LE(size >>> 0, 18); // compressed size
  buf.writeUInt32LE(size >>> 0, 22); // uncompressed size
  buf.writeUInt16LE(nameBuf.length, 26);
  buf.writeUInt16LE(0, 28); // extra field length
  nameBuf.copy(buf, 30);

  return buf;
}

function createCentralDirectoryRecord(entry: ZipEntry): Buffer {
  const nameBuf = Buffer.from(entry.name, 'utf8');
  const { time, date } = dateToDos(entry.mtime);
  const buf = Buffer.alloc(46 + nameBuf.length);

  buf.writeUInt32LE(0x02014b50, 0); // central directory signature
  buf.writeUInt16LE(0x0314, 4); // version made by (UNIX, v2.0)
  buf.writeUInt16LE(20, 6); // version needed to extract
  buf.writeUInt16LE(0x0800, 8); // general purpose bit flag: UTF-8 filename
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

async function computeFileCrc(filePath: string): Promise<number> {
  const stream = createReadStream(filePath);
  let crc = 0;
  for await (const chunk of stream) {
    crc = zlib.crc32(chunk as Buffer, crc);
  }
  return crc >>> 0;
}

async function prepareZipEntries(
  username: string,
  assetRows: (typeof assets.$inferSelect)[]
): Promise<ZipEntryInput[]> {
  const entries: ZipEntryInput[] = [];

  for (const asset of assetRows) {
    const filePath = buildAlbumPath({ username }, asset.relativePath);
    const stat = await fs.stat(filePath);
    const crc = await computeFileCrc(filePath);

    entries.push({
      filePath,
      name: sanitizeFilename(asset.filename),
      size: stat.size,
      crc,
      mtime: asset.fileMtime,
    });
  }

  return entries;
}

async function* generateZip(
  entries: ZipEntryInput[]
): AsyncGenerator<Buffer, void, unknown> {
  let offset = 0;
  const centralDirectory: ZipEntry[] = [];

  for (const entry of entries) {
    const header = createLocalFileHeader(entry.name, entry.crc, entry.size, entry.mtime);
    const localHeaderOffset = offset;
    yield header;
    offset += header.length;

    for await (const chunk of createReadStream(entry.filePath)) {
      yield chunk as Buffer;
    }
    offset += entry.size;

    centralDirectory.push({ ...entry, offset: localHeaderOffset });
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
  ownerId: string,
  albumId: string
): Promise<{ filename: string; stream: Readable }> {
  const [album] = await db
    .select()
    .from(albums)
    .where(and(eq(albums.id, albumId), eq(albums.ownerId, ownerId)))
    .limit(1);

  if (!album) {
    throw new AlbumNotFoundError();
  }

  const [owner] = await db
    .select({ username: users.username })
    .from(users)
    .where(eq(users.id, ownerId))
    .limit(1);

  if (!owner) {
    throw new Error('Owner not found');
  }

  const assetRows = await db
    .select()
    .from(assets)
    .where(and(eq(assets.albumId, albumId), eq(assets.ownerId, ownerId)));

  const entries = await prepareZipEntries(owner.username, assetRows);
  const sanitizedAlbumName = sanitizeFilename(album.name);
  const filename = `${sanitizedAlbumName}.zip`;

  return {
    filename,
    stream: Readable.from(generateZip(entries)),
  };
}
