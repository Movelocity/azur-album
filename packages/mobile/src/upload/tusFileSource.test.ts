import { describe, expect, it, vi } from 'vitest';
import { ExpoFileSource, type ByteFileHandle } from './tusFileSource';

function mockHandle(bytes: Uint8Array): ByteFileHandle {
  let offset = 0;
  return {
    get offset() {
      return offset;
    },
    set offset(value: number | null) {
      offset = value ?? 0;
    },
    readBytes(length: number) {
      const end = Math.min(offset + length, bytes.byteLength);
      const slice = bytes.subarray(offset, end);
      offset = end;
      return slice;
    },
    close: vi.fn(),
  };
}

describe('ExpoFileSource', () => {
  it('reads a chunk and attaches .size for tus-js-client', async () => {
    const data = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]);
    const source = new ExpoFileSource(mockHandle(data), data.byteLength);

    const first = await source.slice(0, 3);
    expect(Array.from(first.value)).toEqual([1, 2, 3]);
    expect(first.value.size).toBe(3);
    expect(first.done).toBe(false);

    const second = await source.slice(3, 8);
    expect(Array.from(second.value)).toEqual([4, 5, 6, 7, 8]);
    expect(second.value.size).toBe(5);
    expect(second.done).toBe(true);
  });

  it('returns empty done slice when start is past EOF', async () => {
    const data = Uint8Array.from([1, 2]);
    const source = new ExpoFileSource(mockHandle(data), data.byteLength);
    const result = await source.slice(2, 5);
    expect(result.value.size).toBe(0);
    expect(result.done).toBe(true);
  });

  it('clamps end to file size', async () => {
    const data = Uint8Array.from([9, 8, 7]);
    const source = new ExpoFileSource(mockHandle(data), data.byteLength);
    const result = await source.slice(1, 100);
    expect(Array.from(result.value)).toEqual([8, 7]);
    expect(result.value.size).toBe(2);
    expect(result.done).toBe(true);
  });
});
