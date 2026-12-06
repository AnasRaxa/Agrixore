const seg = (marker: number, payload: number[]) => [0xff, marker, (payload.length + 2) >> 8, (payload.length + 2) & 0xff, ...payload];
const text = (s: string) => [...Buffer.from(s, 'latin1')];
/** A minimal JPEG-shaped file: enough structure for the parser (not a picture anyone could view). */
export function fakeJpeg({ exif = true, width = 640, height = 480 } = {}): Buffer {
  return Buffer.from([
    0xff, 0xd8,
    ...seg(0xe0, text('JFIF\0\x01\x01\0\0\x01\0\x01\0\0')),
    ...(exif ? seg(0xe1, text('Exif\0\0GPS 30.04N 72.35E')) : []),
    ...seg(0xfe, text('camera comment')),
    ...seg(0xdb, new Array(65).fill(1)),
    ...seg(0xc0, [8, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0]),
    ...seg(0xda, [1, 1, 0, 0, 0x3f, 0]),
    0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd9,
  ]);
}
