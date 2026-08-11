import { describe, expect, it } from 'vitest';
import {
  canPreviewOriginalImage,
  guessMimeType,
  isHeicLikeImage,
  isLikelyMedia,
  isVideoAsset,
} from './mediaUtils';

describe('isLikelyMedia', () => {
  it('accepts image and video mime types', () => {
    expect(isLikelyMedia({ mimeType: 'image/jpeg' })).toBe(true);
    expect(isLikelyMedia({ mimeType: 'video/mp4' })).toBe(true);
  });

  it('accepts wildcard/octet-stream when filename looks like media', () => {
    expect(
      isLikelyMedia({
        mimeType: '*/*',
        filename: 'IMG_001.jpg',
      }),
    ).toBe(true);
    expect(
      isLikelyMedia({
        mimeType: 'application/octet-stream',
        filename: 'clip.mp4',
      }),
    ).toBe(true);
  });

  it('rejects non-media files', () => {
    expect(isLikelyMedia({ mimeType: 'application/pdf', filename: 'a.pdf' })).toBe(false);
    expect(isLikelyMedia({ mimeType: '*/*', filename: 'notes.txt' })).toBe(false);
  });
});

describe('guessMimeType', () => {
  it('keeps concrete mime types', () => {
    expect(guessMimeType({ mimeType: 'image/png', filename: 'x.png' })).toBe('image/png');
  });

  it('infers from extension when mime is wildcard', () => {
    expect(guessMimeType({ mimeType: '*/*', filename: 'a.HEIC' })).toBe('image/heic');
    expect(guessMimeType({ mimeType: 'application/octet-stream', filename: 'b.mov' })).toBe(
      'video/quicktime',
    );
  });
});

describe('isVideoAsset', () => {
  it('detects video from mimeType (API shape)', () => {
    expect(isVideoAsset({ mimeType: 'video/mp4', filename: 'a.mp4' })).toBe(true);
    expect(isVideoAsset({ mimeType: 'image/jpeg', filename: 'a.jpg' })).toBe(false);
  });

  it('falls back to filename / type', () => {
    expect(isVideoAsset({ mimeType: '', filename: 'clip.MOV' })).toBe(true);
    expect(isVideoAsset({ type: 'video', mimeType: 'application/octet-stream' })).toBe(true);
  });
});

describe('canPreviewOriginalImage', () => {
  it('allows common Android-decodable formats', () => {
    expect(canPreviewOriginalImage({ mimeType: 'image/jpeg' })).toBe(true);
    expect(canPreviewOriginalImage({ mimeType: 'image/png' })).toBe(true);
    expect(canPreviewOriginalImage({ mimeType: 'image/webp' })).toBe(true);
  });

  it('rejects HEIC/AVIF/video', () => {
    expect(isHeicLikeImage({ mimeType: 'image/heic' })).toBe(true);
    expect(canPreviewOriginalImage({ mimeType: 'image/heic' })).toBe(false);
    expect(canPreviewOriginalImage({ mimeType: 'image/avif' })).toBe(false);
    expect(canPreviewOriginalImage({ mimeType: 'video/mp4' })).toBe(false);
  });
});
