import { describe, expect, it } from 'vitest';
import { kmToDistrict, nearestFirst, unitKey } from './nearby';

const vehari = { lat: 30.04, lon: 72.35 };
const rows = [
  { districtId: 'lahore', id: 'a' },
  { districtId: 'multan', id: 'b' },
  { districtId: 'vehari', id: 'c' },
  { districtId: 'atlantis', id: 'd' },
  { districtId: 'vehari', id: 'b2' },
];

describe('nearestFirst', () => {
  it('puts the farmer’s own district first, then nearer ones, unknown districts last', () => {
    const out = nearestFirst(rows, vehari, (r) => r.districtId, (r) => r.id).map((r) => r.id);
    expect(out).toEqual(['b2', 'c', 'b', 'a', 'd']);
  });
  it('keeps a stable name order without a location', () => {
    expect(nearestFirst(rows, null, (r) => r.districtId, (r) => r.id).map((r) => r.id)).toEqual(['a', 'b', 'b2', 'c', 'd']);
  });
  it('measures distance to a district centre', () => {
    expect(kmToDistrict(vehari, 'vehari')).toBe(0);
    expect(kmToDistrict(vehari, 'multan')).toBeGreaterThan(50);
    expect(kmToDistrict(vehari, 'multan')).toBeLessThan(120);
    expect(kmToDistrict(null, 'multan')).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('unitKey', () => {
  it('maps units to translation keys, with per 40 kg for old or unknown data', () => {
    expect(unitKey('PKR/kg')).toBe('mandi.units.kg');
    expect(unitKey('PKR/dozen')).toBe('mandi.units.dozen');
    expect(unitKey(undefined)).toBe('mandi.units.40kg');
    expect(unitKey('PKR/ton')).toBe('mandi.units.40kg');
  });
});
