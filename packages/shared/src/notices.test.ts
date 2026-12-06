import { describe, expect, it } from 'vitest';
import { RELEVANCE, isNoticeActive, rankNotices, relevanceOf } from './notices';

const n = (id: string, over: Partial<{ districtIds: string[]; provinces: ('punjab' | 'sindh')[]; urgent: boolean; crops: string[]; startsOn: string; endsOn: string; publishedAt: string }> = {}) => ({
  id, districtIds: [], provinces: [], urgent: false, crops: [], startsOn: '2026-12-01', endsOn: '2026-12-31', publishedAt: '2026-12-01T10:00:00Z', ...over,
});
const vehariFarmer = { districtId: 'vehari', crops: ['cotton'] };
const TODAY = '2026-12-06';

describe('relevanceOf', () => {
  it('knows own district, nearby districts, province, all Pakistan and other areas', () => {
    expect(relevanceOf(n('a', { districtIds: ['vehari'] }), vehariFarmer)).toBe(RELEVANCE.here);
    expect(relevanceOf(n('a', { districtIds: ['vehari'], urgent: true }), vehariFarmer)).toBe(RELEVANCE.urgentHere);
    expect(relevanceOf(n('a', { districtIds: ['multan'] }), vehariFarmer)).toBe(RELEVANCE.nearby); // about 85 km
    expect(relevanceOf(n('a', { districtIds: ['multan'], urgent: true }), vehariFarmer)).toBe(RELEVANCE.urgentHere);
    expect(relevanceOf(n('a', { provinces: ['punjab'] }), vehariFarmer)).toBe(RELEVANCE.province);
    expect(relevanceOf(n('a'), vehariFarmer)).toBe(RELEVANCE.everywhere);
    expect(relevanceOf(n('a', { districtIds: ['lahore'] }), vehariFarmer)).toBe(RELEVANCE.other); // about 250 km
    expect(relevanceOf(n('a', { provinces: ['sindh'] }), vehariFarmer)).toBe(RELEVANCE.other);
  });
  it('uses GPS coordinates when the farmer has them', () => {
    const nearLahore = { districtId: null, lat: 31.5, lon: 74.3, crops: [] };
    expect(relevanceOf(n('a', { districtIds: ['lahore'] }), nearLahore)).toBe(RELEVANCE.nearby);
    expect(relevanceOf(n('a', { provinces: ['punjab'] }), nearLahore)).toBe(RELEVANCE.other); // no district known, so no province
  });
  it('treats a farmer without a location as seeing only all-Pakistan notices', () => {
    const nowhere = { districtId: null, crops: [] };
    expect(relevanceOf(n('a'), nowhere)).toBe(RELEVANCE.everywhere);
    expect(relevanceOf(n('a', { districtIds: ['vehari'] }), nowhere)).toBe(RELEVANCE.other);
  });
});

describe('rankNotices', () => {
  const list = [
    n('pakistan'),
    n('lahore', { districtIds: ['lahore'] }),
    n('punjab', { provinces: ['punjab'] }),
    n('multan', { districtIds: ['multan'] }),
    n('vehari-old', { districtIds: ['vehari'], publishedAt: '2026-12-01T09:00:00Z' }),
    n('vehari-new', { districtIds: ['vehari'], publishedAt: '2026-12-05T09:00:00Z' }),
    n('vehari-urgent', { districtIds: ['vehari'], urgent: true, publishedAt: '2026-11-30T09:00:00Z' }),
    n('expired', { districtIds: ['vehari'], endsOn: '2026-12-05' }),
    n('future', { districtIds: ['vehari'], startsOn: '2026-12-07' }),
  ];
  it('puts my area first and hides other areas, expired and future notices', () => {
    expect(rankNotices(list, vehariFarmer, TODAY).map((x) => x.id)).toEqual(['vehari-urgent', 'vehari-new', 'vehari-old', 'multan', 'punjab', 'pakistan']);
  });
  it('shows other areas last in the All view', () => {
    expect(rankNotices(list, vehariFarmer, TODAY, true).map((x) => x.id).slice(-1)).toEqual(['lahore']);
  });
  it('puts notices for my crops first inside a group', () => {
    const out = rankNotices([n('wheat', { crops: ['wheat'], publishedAt: '2026-12-05T00:00:00Z' }), n('cotton', { crops: ['cotton'] }), n('any')], vehariFarmer, TODAY);
    expect(out.map((x) => x.id)).toEqual(['cotton', 'wheat', 'any']);
  });
  it('counts the first and last day as active', () => {
    expect(isNoticeActive({ startsOn: TODAY, endsOn: TODAY }, TODAY)).toBe(true);
  });
});
