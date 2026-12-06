import { describe, expect, it } from 'vitest';
import type { AdDto } from '@agrixore/shared';
import { filterAds, kmToAd, parsePrice, sortNearest } from './ads';

/** Test ads only. */
const ad = (over: Partial<AdDto>): AdDto => ({
  id: 'x', category: 'seeds', kind: 'sale', title: 'Test', description: '', price: 1, priceUnit: 'bag', negotiable: false, districtId: 'lahore',
  whatsapp: false, photoIds: [], sellerName: 'T', postedAt: '2026-10-01T00:00:00Z', expiresAt: '2026-10-31T00:00:00Z', ...over,
});
const VEHARI = { lat: 30.04, lon: 72.35 };

describe('marketplace sorting and search', () => {
  it('puts the nearest district first, then the newest', () => {
    const ads = [
      ad({ id: 'lahore', districtId: 'lahore' }),
      ad({ id: 'multan-old', districtId: 'multan', postedAt: '2026-10-01T00:00:00Z' }),
      ad({ id: 'vehari', districtId: 'vehari' }),
      ad({ id: 'multan-new', districtId: 'multan', postedAt: '2026-10-05T00:00:00Z' }),
    ];
    expect(sortNearest(ads, VEHARI).map((a) => a.id)).toEqual(['vehari', 'multan-new', 'multan-old', 'lahore']);
    expect(sortNearest(ads, null)[0]?.id).toBe('multan-new');
  });
  it('gives the distance to the ad district', () => {
    expect(kmToAd({ districtId: 'vehari' }, VEHARI)).toBe(0);
    expect(kmToAd({ districtId: 'multan' }, VEHARI)).toBeGreaterThan(50);
    expect(kmToAd({ districtId: 'multan' }, null)).toBeNull();
  });
  it('filters by category, kind, district and words in any order', () => {
    const ads = [
      ad({ id: 'a', title: 'Wheat seed bags', category: 'seeds', place: 'Chak 5' }),
      ad({ id: 'b', title: 'Tractor', category: 'machinery', kind: 'rent', description: 'With driver' }),
    ];
    const none = { category: null, kind: null, districtId: null, query: '' };
    expect(filterAds(ads, none)).toHaveLength(2);
    expect(filterAds(ads, { ...none, kind: 'rent' }).map((a) => a.id)).toEqual(['b']);
    expect(filterAds(ads, { ...none, category: 'seeds' }).map((a) => a.id)).toEqual(['a']);
    expect(filterAds(ads, { ...none, query: 'driver TRACTOR' }).map((a) => a.id)).toEqual(['b']);
    expect(filterAds(ads, { ...none, query: 'chak' }).map((a) => a.id)).toEqual(['a']);
    expect(filterAds(ads, { ...none, districtId: 'multan' })).toHaveLength(0);
  });
  it('reads a price typed with commas or spaces', () => {
    expect(parsePrice('12,500')).toBe(12500);
    expect(parsePrice(' 5 000 ')).toBe(5000);
    expect(parsePrice('')).toBeNull();
    expect(parsePrice('12.5')).toBeNull();
    expect(parsePrice('abc')).toBeNull();
  });
});
