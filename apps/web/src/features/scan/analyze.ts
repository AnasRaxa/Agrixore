import { toScanState, type CropChoice } from '@agrixore/shared';
import { db, type ScanRecord } from '../../db/db';
import { trimOldImages } from '../../db/scans';
import { newId } from '../../lib/id';
import { decodeImage, resizeToBlob } from '../../lib/image';
import { classify, predictionsForCrop } from '../../ml/classifier';
import { PhotoRejectedError, inspectBitmap } from './photoCheck';

/**
 * Decode, downscale (this also strips EXIF/GPS), classify on-device and save to history.
 * The original photo is never stored. Returns the new scan id.
 */
export async function analyzeAndSave(file: File, crop: CropChoice): Promise<string> {
  const bitmap = await decodeImage(file);
  const problem = inspectBitmap(bitmap);
  if (problem) {
    bitmap.close();
    throw new PhotoRejectedError(problem);
  }
  const image = await resizeToBlob(bitmap, 1024, 0.85);
  const thumbnail = await resizeToBlob(bitmap, 256, 0.8);
  const result = await classify(bitmap, crop, file.size);

  const top = result.predictions[0];
  const check = result.cropCheck;
  const record: ScanRecord = {
    id: newId(),
    createdAt: Date.now(),
    crop: check.crop,
    topClassId: top?.classId ?? 'unknown',
    confidence: top?.probability ?? 0,
    // Other plants are turned away like non-leaf photos; "Not sure" never shows more than "possible" (F-DD-02).
    state: check.verdict === 'notCrop' ? 'not_a_leaf' : toScanState(top, { capped: check.chosen === 'unknown' }),
    predictions: result.predictions,
    cropCheck: check,
    logits: result.logits,
    caution: result.caution,
    modelVersion: result.modelVersion,
    engine: result.engine,
    experimental: result.experimental,
    thumbnail,
    image,
  };
  await db.scans.add(record);
  await trimOldImages();
  return record.id;
}

/**
 * The farmer disagrees with the crop check ("show as Corn instead" / "show a result anyway"): show the result
 * for their own crop choice from the saved logits. The trust level is capped because the photo did not look
 * like that crop. Returns false when that is not possible (demo scan, or saved by an older model version).
 */
export async function showAsChosenCrop(scan: ScanRecord): Promise<boolean> {
  if (!scan.logits || !scan.cropCheck) return false;
  const crop = scan.cropCheck.chosen;
  const res = await predictionsForCrop(scan.logits, scan.modelVersion, crop);
  if (!res) return false;
  const top = res.predictions[0];
  await db.scans.update(scan.id, {
    crop,
    predictions: res.predictions,
    topClassId: top?.classId ?? 'unknown',
    confidence: top?.probability ?? 0,
    state: toScanState(top, { capped: true }),
    caution: res.caution,
    cropCheck: { ...scan.cropCheck, verdict: 'overridden', crop },
  });
  return true;
}
