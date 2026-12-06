import { CROPS, type CropChoice, type CropId } from '@agrixore/shared';
import type { CropHeadThresholds, CropProbabilities } from './types';

/**
 * What the crop check concluded about a photo:
 * - match: the photo fits the chosen crop (or the check could not tell otherwise)
 * - switched: another crop is clearly more likely, so that crop's diseases are used
 * - detected: the farmer chose "Not sure" and the crop was recognised
 * - unclear: "Not sure" and the crop could not be recognised; all classes are used
 * - notCrop: the photo looks like some other plant or no leaf at all
 * - overridden: the farmer asked to see the result for their own choice after a switch or rejection
 */
export type CropVerdict = 'match' | 'switched' | 'detected' | 'unclear' | 'notCrop' | 'overridden';

export interface CropCheck {
  verdict: CropVerdict;
  /** The crop whose diseases were used for the result. */
  crop: CropChoice;
  /** The crop the farmer picked on the scan screen. */
  chosen: CropChoice;
  /** The best-matching crop according to the model, and how sure it is (0..1). */
  detected?: CropId;
  probability?: number;
}

/**
 * Pure decision used after every scan (mirror: ml/scripts/crop_head.py `decide`, keep in sync).
 * Without a crop head (older models) the chosen crop is always used.
 */
export function checkCrop(chosen: CropChoice, probs: CropProbabilities | null, th: CropHeadThresholds | null): CropCheck {
  if (!probs || !th) return { verdict: 'match', crop: chosen, chosen };
  const best = CROPS.reduce<CropId>((a, b) => (probs[b] > probs[a] ? b : a), CROPS[0]);
  const detected = { detected: best, probability: probs[best] };
  if (probs.other >= th.otherMin) return { verdict: 'notCrop', crop: chosen, chosen, detected: undefined, probability: probs.other };
  if (chosen === 'unknown') {
    return probs[best] >= th.detectMin ? { verdict: 'detected', crop: best, chosen, ...detected } : { verdict: 'unclear', crop: 'unknown', chosen, ...detected };
  }
  if (best !== chosen && probs[best] >= th.switchMin) return { verdict: 'switched', crop: best, chosen, ...detected };
  return { verdict: 'match', crop: chosen, chosen, ...detected };
}
