import { describe, expect, it } from 'vitest';
import { sprayAdvice } from './spray';

const day = { date: '2027-01-02', tMax: 20, tMin: 8, rainProb: 0, rainMm: 0, et0: null, code: 0 };

describe('sprayAdvice', () => {
  it('blocks on rain before wind', () => expect(sprayAdvice(30, { ...day, rainProb: 70 }, false)).toBe('rain'));
  it('blocks on strong wind', () => expect(sprayAdvice(20, day, false)).toBe('wind'));
  it('allows a calm dry day', () => expect(sprayAdvice(8, day, false)).toBe('ok'));
});
