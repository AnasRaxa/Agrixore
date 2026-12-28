import type { MandiPriceDto } from '@agrixore/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { buildTestApp } from '../../test/helpers';
import { fixtureData } from '../../test/fixtures';
import { emptyData, type MandiData } from './seed';

const row = (over: Partial<MandiPriceDto>): MandiPriceDto => ({
  commodityId: 'wheat', marketId: 'm1', districtId: 'faisalabad', marketDate: '2026-01-10',
  min: 100, modal: 110, max: 120, unit: 'PKR/40kg', currency: 'PKR', source: 'test-fixture', sample: false, ...over,
});

const market = (id: string, districtId: string) => ({ id, districtId, name: { en: id, ur: id } });
/** Prices are only shown for mandis in the catalog, so the fixtures' mandis are added to it. */
const markets = [...fixtureData.markets, market('m1', 'faisalabad'), market('m2', 'multan'), market('faisalabad-manual', 'faisalabad'), market('faisalabad-other', 'faisalabad')];

// Test fixture values only. They are not real prices.
const fixture: MandiData = {
  commodities: fixtureData.commodities,
  markets,
  prices: [
    row({ marketDate: '2026-01-08', modal: 101 }),
    row({ marketDate: '2026-01-09', modal: 105 }),
    row({ marketDate: '2026-01-10', modal: 110 }),
    row({ commodityId: 'rice', marketDate: '2026-01-10', modal: 210 }),
    row({ marketId: 'm2', districtId: 'multan', marketDate: '2026-01-09', modal: 120 }),
  ],
};

describe('GET /mandi/commodities and /markets', () => {
  it('lists commodities with Urdu and English names', async () => {
    const res = await request(buildTestApp()).get('/api/v1/mandi/commodities');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(7);
    expect(res.body.data[0]).toEqual(expect.objectContaining({ id: expect.any(String), name: { en: expect.any(String), ur: expect.any(String) }, unit: 'PKR/40kg' }));
  });

  it('filters markets by district', async () => {
    const res = await request(buildTestApp()).get('/api/v1/mandi/markets?district=vehari');
    expect(res.body.data.map((m: { districtId: string }) => m.districtId)).toEqual(['vehari']);
  });
});

describe('GET /mandi/prices', () => {
  it('filters by commodity and district', async () => {
    const res = await request(buildTestApp({ data: fixture })).get('/api/v1/mandi/prices?commodity=wheat&district=multan');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({ districtId: 'multan', modal: 120 });
  });

  it('returns the newest market day first', async () => {
    const res = await request(buildTestApp({ data: fixture })).get('/api/v1/mandi/prices?commodity=wheat&district=faisalabad');
    expect(res.body.data.map((r: MandiPriceDto) => r.marketDate)).toEqual(['2026-01-10', '2026-01-09', '2026-01-08']);
  });

  it('filters by date range (inclusive)', async () => {
    const res = await request(buildTestApp({ data: fixture })).get('/api/v1/mandi/prices?commodity=wheat&district=faisalabad&from=2026-01-09&to=2026-01-09');
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].marketDate).toBe('2026-01-09');
  });

  it('paginates and reports totals', async () => {
    const res = await request(buildTestApp({ data: fixture })).get('/api/v1/mandi/prices?pageSize=2&page=2');
    expect(res.body.meta).toEqual({ page: 2, pageSize: 2, total: 5 });
    expect(res.body.data).toHaveLength(2);
  });

  it.each([
    ['pageSize=0'], ['pageSize=501'], ['page=0'], ['from=yesterday'], ['from=2026-02-01&to=2026-01-01'], ['commodity=Wheat!'],
  ])('rejects invalid query %s with a 400', async (qs) => {
    const res = await request(buildTestApp()).get(`/api/v1/mandi/prices?${qs}`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /mandi/prices/latest', () => {
  it('returns one row per commodity and market, the newest', async () => {
    const res = await request(buildTestApp({ data: fixture })).get('/api/v1/mandi/prices/latest');
    expect(res.status).toBe(200);
    const keys = res.body.data.map((r: MandiPriceDto) => `${r.commodityId}|${r.marketId}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(res.body.data.find((r: MandiPriceDto) => r.commodityId === 'wheat' && r.marketId === 'm1')).toMatchObject({ marketDate: '2026-01-10', modal: 110 });
  });
});

describe('real prices beside sample prices', () => {
  // Fixture values only, not real prices.
  const mixed: MandiData = {
    commodities: fixtureData.commodities,
    markets,
    prices: [
      row({ marketId: 'faisalabad-sample', source: 'sample', sample: true, modal: 999 }),
      row({ marketId: 'faisalabad-manual', source: 'manual', modal: 110 }),
      row({ marketId: 'faisalabad-other', source: 'manual', modal: 115 }),
      row({ commodityId: 'rice', marketId: 'faisalabad-sample', source: 'sample', sample: true, modal: 210 }),
    ],
  };

  it('hides the sample row when a real price exists for the same commodity and district', async () => {
    const res = await request(buildTestApp({ data: mixed })).get('/api/v1/mandi/prices/latest');
    const wheat = res.body.data.filter((r: MandiPriceDto) => r.commodityId === 'wheat');
    expect(wheat.map((r: MandiPriceDto) => r.marketId).sort()).toEqual(['faisalabad-manual', 'faisalabad-other']);
    expect(wheat.every((r: MandiPriceDto) => !r.sample)).toBe(true);
  });

  it('keeps sample rows where there is no real price yet', async () => {
    const res = await request(buildTestApp({ data: mixed })).get('/api/v1/mandi/prices/latest');
    expect(res.body.data.find((r: MandiPriceDto) => r.commodityId === 'rice')).toMatchObject({ sample: true });
  });
});

describe('sample data safety', () => {
  it('flags every sample row as sample', async () => {
    const res = await request(buildTestApp()).get('/api/v1/mandi/prices/latest');
    expect(res.body.data.length).toBeGreaterThan(0);
    expect(res.body.data.every((r: MandiPriceDto) => r.sample === true && r.source === 'sample')).toBe(true);
  });

  it('never invents prices: with no data the list is empty', async () => {
    const res = await request(buildTestApp({ data: emptyData })).get('/api/v1/mandi/prices/latest');
    expect(res.body.data).toEqual([]);
  });

  it('lets clients cache price lists briefly', async () => {
    const res = await request(buildTestApp()).get('/api/v1/mandi/prices/latest');
    expect(res.headers['cache-control']).toContain('max-age=300');
  });
});

describe('prices outside the catalog', () => {
  it('are not shown when their mandi or crop is not in the catalog', async () => {
    const data: MandiData = { commodities: fixtureData.commodities, markets, prices: [row({}), row({ marketId: 'gone' }), row({ commodityId: 'gold' })] };
    const res = await request(buildTestApp({ data })).get('/api/v1/mandi/prices/latest');
    expect(res.body.data.map((r: MandiPriceDto) => `${r.commodityId}|${r.marketId}`)).toEqual(['wheat|m1']);
  });
});
