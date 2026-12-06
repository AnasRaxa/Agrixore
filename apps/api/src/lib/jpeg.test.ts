import { describe, expect, it } from 'vitest';
import { fakeJpeg } from '../test/jpeg';
import { cleanJpeg } from './jpeg';

describe('cleanJpeg', () => {
  it('removes EXIF (with GPS) and comments, keeps the picture data and reads the size', () => {
    const input = fakeJpeg();
    const out = cleanJpeg(input);
    expect(out).not.toBeNull();
    expect(out?.width).toBe(640);
    expect(out?.height).toBe(480);
    const s = out?.data.toString('latin1') ?? '';
    expect(s).not.toContain('Exif');
    expect(s).not.toContain('GPS');
    expect(s).not.toContain('camera comment');
    expect(s).toContain('JFIF');
    expect(out?.data.subarray(-7)).toEqual(input.subarray(-7));
  });
  it('leaves a clean JPEG unchanged apart from comments', () => {
    const out = cleanJpeg(fakeJpeg({ exif: false }));
    expect(out?.data.length).toBe(fakeJpeg({ exif: false }).length - 18);
  });
  it('refuses files that are not JPEGs or are cut short', () => {
    expect(cleanJpeg(Buffer.from('\x89PNG\r\n\x1a\n0000', 'latin1'))).toBeNull();
    expect(cleanJpeg(Buffer.from('<svg></svg>'))).toBeNull();
    expect(cleanJpeg(fakeJpeg().subarray(0, 40))).toBeNull();
    expect(cleanJpeg(Buffer.from([0xff, 0xd8, 0xff, 0xd9]))).toBeNull();
  });
});
