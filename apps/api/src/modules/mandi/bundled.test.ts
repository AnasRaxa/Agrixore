import { describe, expect, it } from 'vitest';
import { DEFAULT_COMMODITIES, DISTRICT_IDS, MANDI_UNIT, isRealDate } from '@agrixore/shared';
import { CatalogService } from '../admin/catalogService';
import { AMIS_SOURCE, BUNDLED_CROPS, BUNDLED_MARKETS, BUNDLED_PRICES, ensureBundledPrices } from './bundled';
import { InMemoryMandiRepo } from './inMemoryRepo';
import { emptyData } from './seed';

describe('bundled AMIS prices', () => {
  const cropIds = new Set([...DEFAULT_COMMODITIES.map((c) => c.id), ...BUNDLED_CROPS.map((c) => c.id)]);
  const marketIds = new Set(BUNDLED_MARKETS.map((m) => m.id));

  it('point at known crops, mandis and districts, with real dates and one rate per row', () => {
    for (const p of BUNDLED_PRICES) {
      expect(cropIds.has(p.commodityId), p.commodityId).toBe(true);
      expect(marketIds.has(p.marketId), p.marketId).toBe(true);
      expect(DISTRICT_IDS).toContain(p.districtId);
      expect(p.marketDate && isRealDate(p.marketDate)).toBe(true);
      expect(p.min).toBe(p.modal);
      expect(p.max).toBe(p.modal);
      expect(Number.isInteger(p.modal) && p.modal > 0).toBe(true);
      expect(p).toMatchObject({ unit: MANDI_UNIT, currency: 'PKR', source: AMIS_SOURCE, sample: false });
    }
  });

  it('have one row per crop and mandi', () => {
    const keys = BUNDLED_PRICES.map((p) => `${p.commodityId}|${p.marketId}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('are stored per maund: 4,150 per 100 kg becomes 1,660 per 40 kg', () => {
    expect(BUNDLED_PRICES.find((p) => p.marketId === 'vehari-amis' && p.commodityId === 'potato')?.modal).toBe(1660);
  });

  it('are added once, with their crops and mandis, and never overwrite a saved price', async () => {
    const repo = new InMemoryMandiRepo(emptyData);
    await new CatalogService(repo).ensureDefaults();
    // An admin already saved Vehari potato for the same day: it must stay as it is.
    const first = BUNDLED_PRICES[0];
    if (!first) throw new Error('no bundled prices');
    await repo.createMarket({ id: first.marketId, name: { en: 'Mine', ur: 'میری' }, districtId: first.districtId, active: false });
    await repo.upsertManualPrices([{ ...first, marketDate: first.marketDate as string, min: 1, modal: 2, max: 3 }], 'admin@x.co');

    expect(await ensureBundledPrices(repo)).toBe(BUNDLED_PRICES.length - 1);
    expect(await ensureBundledPrices(repo)).toBe(0);

    const all = await repo.findPrices({}, { skip: 0, limit: 500 });
    expect(all.total).toBe(BUNDLED_PRICES.length);
    expect(all.rows.find((r) => r.commodityId === first.commodityId && r.marketId === first.marketId)).toMatchObject({ modal: 2, source: 'manual' });
    // The admin's hidden mandi stays hidden and keeps its name.
    expect((await repo.listAllMarkets()).find((m) => m.id === first.marketId)).toMatchObject({ active: false, name: { en: 'Mine' } });
    expect((await repo.listCommodities()).map((c) => c.id)).toEqual(expect.arrayContaining(['rice-irri', 'potato-store', 'wheat']));
  });
});
