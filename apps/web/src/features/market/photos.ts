import { AD_LIMITS } from '@agrixore/shared';
import { decodeImage, resizeToBlob } from '../../lib/image';

export interface PreparedPhoto { blob: Blob; base64: string; url: string }

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read photo'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Turns a camera or gallery photo into a small JPEG for an ad: the right way up, at most 1280 px, and with all
 * EXIF/GPS data removed (re-drawn on a canvas). The original file never leaves the phone.
 */
export async function preparePhoto(file: Blob): Promise<PreparedPhoto> {
  const bitmap = await decodeImage(file);
  try {
    let blob = await resizeToBlob(bitmap, 1280, 0.8);
    if (blob.size > AD_LIMITS.photoBytes * 0.85) blob = await resizeToBlob(bitmap, 960, 0.7);
    if (blob.size > AD_LIMITS.photoBytes) throw new Error('Photo too large');
    return { blob, base64: await toBase64(blob), url: URL.createObjectURL(blob) };
  } finally {
    bitmap.close();
  }
}
