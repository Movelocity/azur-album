/** Minimal handle surface used for chunked tus reads (matches expo FileHandle). */
export interface ByteFileHandle {
  offset: number | null;
  readBytes(length: number): Uint8Array;
  close(): void;
}

/** Uint8Array with `.size` so tus-js-client can measure the chunk (see BufferSource). */
export type SizedChunk = Uint8Array & { size: number };

export function withChunkSize(bytes: Uint8Array): SizedChunk {
  const chunk = bytes as SizedChunk;
  chunk.size = bytes.byteLength;
  return chunk;
}

/**
 * Chunked file source for tus-js-client.
 * Avoids the default RN path that XHR-fetches the entire file as a Blob
 * (OOM / "cannot fetch file.uri as Blob" on Android videos).
 */
export class ExpoFileSource {
  constructor(
    private readonly handle: ByteFileHandle,
    readonly size: number,
  ) {}

  async slice(start: number, end: number): Promise<{ value: SizedChunk; done: boolean }> {
    if (start >= this.size) {
      return { value: withChunkSize(new Uint8Array(0)), done: true };
    }
    const clampedEnd = Math.min(end, this.size);
    this.handle.offset = start;
    const chunk = this.handle.readBytes(clampedEnd - start);
    return { value: withChunkSize(chunk), done: clampedEnd >= this.size };
  }

  close(): void {
    this.handle.close();
  }
}
