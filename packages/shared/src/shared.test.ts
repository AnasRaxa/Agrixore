import { describe, expect, it } from 'vitest';
import { convertArea, per100kgToPerMaund, preferRealPrices, toScanState, type Prediction } from './index';

const p = (kind: Prediction['kind'], probability: number): Prediction => ({ classId: 'x', kind, probability });

describe('toScanState', () => {
  it('returns error without predictions', () => expect(toScanState(undefined)).toBe('error'));
  it('is unsure below the possible threshold', () => expect(toScanState(p('disease', 0.3))).toBe('unsure'));
  it('is possible between thresholds', () => expect(toScanState(p('disease', 0.65))).toBe('possible'));
  it('is confident at or above the confident threshold', () => expect(toScanState(p('disease', 0.8))).toBe('confident'));
  it('detects healthy leaves', () => expect(toScanState(p('healthy', 0.9))).toBe('healthy'));
  it('rejects non-leaf photos', () => expect(toScanState(p('negative', 0.9))).toBe('not_a_leaf'));
  it('says only "possibly healthy" below the confident threshold', () => expect(toScanState(p('healthy', 0.6))).toBe('possible'));
  it('caps the trust level for "Not sure" and overridden crops', () => {
    expect(toScanState(p('disease', 0.95), { capped: true })).toBe('possible');
    expect(toScanState(p('healthy', 0.95), { capped: true })).toBe('possible');
    expect(toScanState(p('disease', 0.3), { capped: true })).toBe('unsure');
  });
});

describe('per100kgToPerMaund', () => {
  it('converts a price per 100 kg to a price per 40 kg', () => expect(per100kgToPerMaund(4150)).toBe(1660));
  it('rounds to whole rupees', () => expect(per100kgToPerMaund(6008)).toBe(2403));
});

describe('convertArea', () => {
  it('8 kanal = 1 acre', () => expect(convertArea(8, 'kanal', 'acre')).toBeCloseTo(1, 6));
  it('20 marla = 1 kanal', () => expect(convertArea(20, 'marla', 'kanal')).toBeCloseTo(1, 6));
});

import { DEFAULT_COMMODITIES, DISTRICT_IDS, MANDI_UNITS, addDays, isRealDate, marketIdFor, slugify, todayInPakistan, validatePriceValues } from './index';

describe('validatePriceValues', () => {
  const ok = { min: 3800, modal: 4000, max: 4200 };
  it('accepts a valid price', () => expect(validatePriceValues(ok)).toBeNull());
  it('accepts equal values', () => expect(validatePriceValues({ min: 4000, modal: 4000, max: 4000 })).toBeNull());
  it('requires lowest <= typical <= highest', () => {
    expect(validatePriceValues({ ...ok, min: 4100 })).toMatch(/lowest/);
    expect(validatePriceValues({ ...ok, max: 3900 })).toMatch(/lowest/);
  });
  it('rejects zero, negative, fractional, huge and non-numbers', () => {
    for (const bad of [0, -5, 4000.5, 5_000_000, Number.NaN, Number.POSITIVE_INFINITY]) expect(validatePriceValues({ ...ok, modal: bad }), String(bad)).toBeTruthy();
    expect(validatePriceValues({ ...ok, modal: '4000' as unknown as number })).toBeTruthy();
  });
});

describe('isRealDate', () => {
  it('accepts real dates and rejects impossible or malformed ones', () => {
    expect(isRealDate('2026-10-09')).toBe(true);
    expect(isRealDate('2028-02-29')).toBe(true);
    for (const bad of ['10/09/2026', '2026-13-01', '2026-02-30', '2026-2-3', '']) expect(isRealDate(bad), bad).toBe(false);
  });
});

describe('shared lists and helpers', () => {
  it('starts with 7 crops and has unique district ids', () => {
    expect(DEFAULT_COMMODITIES).toHaveLength(7);
    expect(DEFAULT_COMMODITIES.every((c) => slugify(c.id) === c.id && c.name.en && c.name.ur)).toBe(true);
    expect(new Set(DISTRICT_IDS).size).toBe(DISTRICT_IDS.length);
    expect(MANDI_UNITS[0]).toBe('PKR/40kg');
  });
  it('makes ids from English names', () => {
    expect(slugify('  Vehari Grain Market ')).toBe('vehari-grain-market');
    expect(slugify('Sugar-cane (desi)')).toBe('sugar-cane-desi');
    expect(slugify('گنا')).toBe('');
    expect(slugify('a'.repeat(39) + ' b')).toBe('a'.repeat(39));
  });
  it('names a mandi after its district without repeating it', () => {
    expect(marketIdFor('multan', 'Ghalla Mandi')).toBe('multan-ghalla-mandi');
    expect(marketIdFor('vehari', 'Vehari Grain Market')).toBe('vehari-grain-market');
    expect(marketIdFor('vehari', 'Vehari')).toBe('vehari');
    expect(marketIdFor('vehari', 'منڈی')).toBe('');
  });
  it('uses the Pakistan calendar day', () => {
    expect(todayInPakistan(new Date('2026-10-10T20:00:00Z'))).toBe('2026-10-11'); // already past midnight in Pakistan (UTC+5)
    expect(todayInPakistan(new Date('2026-10-10T18:00:00Z'))).toBe('2026-10-10');
  });
  it('adds days across month ends', () => {
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('preferRealPrices', () => {
  const r = (commodityId: string, districtId: string, sample: boolean) => ({ commodityId, districtId, sample });
  it('drops sample rows where a real price exists for the same commodity and district', () => {
    expect(preferRealPrices([r('wheat', 'multan', true), r('wheat', 'multan', false), r('wheat', 'multan', false)])).toEqual([r('wheat', 'multan', false), r('wheat', 'multan', false)]);
  });
  it('keeps sample rows for other commodities and districts', () => {
    const rows = [r('wheat', 'multan', false), r('rice', 'multan', true), r('wheat', 'lahore', true)];
    expect(preferRealPrices(rows)).toEqual(rows);
  });
});
