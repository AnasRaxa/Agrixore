/**
 * Checks that bytes are a JPEG and removes its metadata segments (EXIF with GPS and camera details, XMP, IPTC,
 * comments) without decoding or re-compressing the picture. The app already strips metadata before upload; this is
 * the server's own check, because uploads are untrusted.
 */

export interface CleanJpeg { data: Buffer; width: number; height: number }

const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
/** APP0 (JFIF), APP2 (colour profile) and APP14 (Adobe colour transform) affect how the picture looks; other APPn are metadata. */
const KEEP_APP = new Set([0xe0, 0xe2, 0xee]);

/** Returns the cleaned JPEG and its size in pixels, or null when the bytes are not a readable JPEG. */
export function cleanJpeg(input: Buffer): CleanJpeg | null {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) return null;
  const out: Buffer[] = [input.subarray(0, 2)];
  let width = 0;
  let height = 0;
  let i = 2;
  while (i + 1 < input.length) {
    if (input[i] !== 0xff) return null;
    // Any number of 0xFF fill bytes may come before a marker.
    let m = i + 1;
    while (m < input.length && input[m] === 0xff) m++;
    const marker = input[m];
    if (marker === undefined) return null;
    const start = m - 1;
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      out.push(input.subarray(start, m + 1));
      i = m + 1;
      continue;
    }
    if (marker === 0xd9 || m + 3 > input.length) return null; // the picture ended before any image data
    const len = input.readUInt16BE(m + 1);
    const end = m + 1 + len;
    if (len < 2 || end > input.length) return null;
    if (SOF.has(marker)) {
      if (len < 7) return null;
      height = input.readUInt16BE(m + 4);
      width = input.readUInt16BE(m + 6);
    }
    if (marker === 0xda) {
      if (!width || !height) return null;
      out.push(input.subarray(start)); // start of the image data: everything from here is kept as it is
      return { data: Buffer.concat(out), width, height };
    }
    const metadata = marker === 0xfe || (marker >= 0xe0 && marker <= 0xef && !KEEP_APP.has(marker));
    if (!metadata) out.push(input.subarray(start, end));
    i = end;
  }
  return null;
}
