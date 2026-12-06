import type { CropChoice, Prediction } from '@agrixore/shared';
import type { CropHead, CropProbabilities, ModelManifest } from './types';

function softmax(values: number[], temperature: number): number[] {
  const scaled = values.map((z) => z / temperature);
  const max = Math.max(...scaled);
  const exps = scaled.map((z) => Math.exp(z - max));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / sum);
}

/** Temperature-scaled softmax over the classes allowed for the crop (+ the not-a-leaf class). Top 3, best first. */
export function predictionsFor(logits: ArrayLike<number>, m: Pick<ModelManifest, 'classes' | 'temperature'>, crop: CropChoice): Prediction[] {
  const allowed = m.classes.filter((c) => crop === 'unknown' || c.crop === crop || c.kind === 'negative');
  const probs = softmax(allowed.map((c) => logits[c.index]), m.temperature);
  return allowed
    .map((c, i) => ({ classId: c.id, kind: c.kind, probability: probs[i] }))
    .sort((a, b) => b.probability - a.probability)
    .slice(0, 3);
}

/** Crop-head output as probabilities per label (maize, wheat, cotton, other). */
export function cropProbabilities(cropLogits: ArrayLike<number>, head: Pick<CropHead, 'labels' | 'temperature'>): CropProbabilities {
  const probs = softmax(Array.from(cropLogits), head.temperature);
  const out: CropProbabilities = { maize: 0, wheat: 0, cotton: 0, other: 0 };
  head.labels.forEach((label, i) => { out[label] = probs[i]; });
  return out;
}
