import { describe, it, expect } from 'vitest';
import { formatBytes } from './formatBytes';

describe('formatBytes', () => {
  it('returns 0 B for zero bytes', () => {
    expect(formatBytes(0)).toBe('0 B');
  });

  it('formats bytes below one KiB', () => {
    expect(formatBytes(512)).toBe('512 B');
  });

  it('formats exact KiB values', () => {
    expect(formatBytes(1024)).toBe('1 KB');
  });

  it('formats MiB with one decimal', () => {
    expect(formatBytes(1536 * 1024)).toBe('1.5 MB');
  });

  it('formats GiB values', () => {
    expect(formatBytes(2 * 1024 * 1024 * 1024)).toBe('2 GB');
  });
});
