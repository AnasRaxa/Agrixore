import { describe, expect, it } from 'vitest';
import { checkCrop } from './cropCheck';
import { cropProbabilities, predictionsFor } from './postprocess';
import type { ClassInfo } from './types';

const TH = { otherMin: 0.6, switchMin: 0.8, detectMin: 0.8 };
const p = (maize: number, wheat: number, cotton: number, other: number) => ({ maize, wheat, cotton, other });

describe('checkCrop', () => {
  it('keeps the chosen crop when the photo matches it', () => {
    expect(checkCrop('maize', p(0.9, 0.05, 0.03, 0.02), TH)).toMatchObject({ verdict: 'match', crop: 'maize', detected: 'maize' });
  });
  it('switches to wheat when Corn was chosen but the photo is clearly wheat', () => {
    expect(checkCrop('maize', p(0.05, 0.9, 0.03, 0.02), TH)).toMatchObject({ verdict: 'switched', crop: 'wheat', chosen: 'maize', detected: 'wheat', probability: 0.9 });
  });
  it('does not switch when the other crop is only somewhat likely', () => {
    expect(checkCrop('maize', p(0.3, 0.65, 0.03, 0.02), TH)).toMatchObject({ verdict: 'match', crop: 'maize' });
  });
  it('rejects photos of other plants', () => {
    expect(checkCrop('cotton', p(0.05, 0.05, 0.2, 0.7), TH)).toMatchObject({ verdict: 'notCrop', crop: 'cotton' });
  });
  it('recognises the crop when the farmer chose Not sure', () => {
    expect(checkCrop('unknown', p(0.02, 0.03, 0.93, 0.02), TH)).toMatchObject({ verdict: 'detected', crop: 'cotton' });
  });
  it('uses all classes when Not sure and the crop is unclear', () => {
    expect(checkCrop('unknown', p(0.4, 0.3, 0.25, 0.05), TH)).toMatchObject({ verdict: 'unclear', crop: 'unknown' });
  });
  it('always uses the chosen crop without a crop head (older models)', () => {
    expect(checkCrop('wheat', null, null)).toEqual({ verdict: 'match', crop: 'wheat', chosen: 'wheat' });
  });
});

describe('postprocess', () => {
  const classes: ClassInfo[] = [
    { index: 0, id: 'maize_a', crop: 'maize', kind: 'disease' },
    { index: 1, id: 'maize_h', crop: 'maize', kind: 'healthy' },
    { index: 2, id: 'wheat_a', crop: 'wheat', kind: 'disease' },
  ];
  it('restricts the softmax to the chosen crop', () => {
    const preds = predictionsFor([1, 0, 5], { classes, temperature: 1 }, 'maize');
    expect(preds.map((x) => x.classId)).toEqual(['maize_a', 'maize_h']);
    expect(preds[0].probability + preds[1].probability).toBeCloseTo(1, 6);
  });
  it('uses every class for Not sure and applies the temperature', () => {
    const hot = predictionsFor([2, 0, 0], { classes, temperature: 1 }, 'unknown')[0].probability;
    const cool = predictionsFor([2, 0, 0], { classes, temperature: 2 }, 'unknown')[0].probability;
    expect(cool).toBeLessThan(hot);
  });
  it('maps crop-head logits to named probabilities', () => {
    const probs = cropProbabilities([0, 0, 0, Math.log(3)], { labels: ['maize', 'wheat', 'cotton', 'other'], temperature: 1 });
    expect(probs.other).toBeCloseTo(0.5, 6);
    expect(probs.maize).toBeCloseTo(1 / 6, 6);
  });
});
