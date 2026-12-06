import { CONFIDENCE_THRESHOLDS } from './constants';
import type { Prediction, ScanState } from './types';

/**
 * Maps the top prediction to the result state shown to the farmer (PRODUCT.md F-DD-05).
 * - "Healthy" needs the same confidence as a confident diagnosis; below that it is "possibly healthy",
 *   so a sick plant is not called healthy on a coin flip.
 * - `capped` (crop "Not sure", or the farmer overrode the crop check) never shows more than "possible" (F-DD-02).
 */
export function toScanState(top: Prediction | undefined, opts: { capped?: boolean } = {}): ScanState {
  if (!top) return 'error';
  const { confident, possible } = CONFIDENCE_THRESHOLDS;
  if (top.probability < possible) return 'unsure';
  if (top.kind === 'negative') return 'not_a_leaf';
  if (opts.capped || top.probability < confident) return 'possible';
  return top.kind === 'healthy' ? 'healthy' : 'confident';
}
