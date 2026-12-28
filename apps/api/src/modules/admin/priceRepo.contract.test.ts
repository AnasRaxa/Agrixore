import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { InMemoryMandiRepo } from '../mandi/inMemoryRepo';
import { CommodityModel, MarketModel, MongoMandiRepo, PriceModel } from '../mandi/mongoRepo';
import { emptyData } from '../mandi/seed';
import type { MandiImportRepo, MandiRepo } from '../mandi/repo';
import type { MandiAdminRepo, MandiCatalogRepo, ManualPriceRow } from './priceRepo';

type Repo = MandiAdminRepo & MandiRepo & MandiCatalogRepo & MandiImportRepo;
const LAHORE = 'lahore-grain-market';
const MULTAN = 'multan-ghalla-mandi';
const p = (over: Partial<ManualPriceRow> = {}): ManualPriceRow => ({
  commodityId: 'wheat', marketId: LAHORE, districtId: 'lahore', unit: 'PKR/40kg', marketDate: '2026-10-11', min: 3800, modal: 4000, max: 4200, ...over,
});
const inMultan = (over: Partial<ManualPriceRow> = {}) => p({ marketId: MULTAN, districtId: 'multan', ...over });
const page = { skip: 0, limit: 50 };
const name = (en: string, ur = 'نام') => ({ en, ur });

interface Harness { repo: Repo; reset: () => Promise<void>; close?: () => Promise<void> }

/**
 * The same behaviour must hold for the in-memory repo (used by the other tests and by `pnpm dev`) and the MongoDB repo.
 * The MongoDB run needs TEST_MONGODB_URI, a throwaway database whose mandi collections are emptied, and is skipped otherwise.
 */
function contract(label: string, make: () => Promise<Harness>, skip = false) {
  describe.skipIf(skip)(`mandi repo contract: ${label}`, () => {
    let h: Harness;
    let repo: Repo;
    beforeAll(async () => {
      h = await make();
    });
    beforeEach(async () => {
      await h.reset();
      repo = h.repo;
    });
    afterAll(() => h.close?.());

    describe('manual prices', () => {
      it('inserts, then updates in place for the same crop, mandi and date', async () => {
        const [first] = await repo.upsertManualPrices([p()], 'a@x.co');
        const [second] = await repo.upsertManualPrices([p({ modal: 4100, max: 4300 })], 'b@x.co');
        expect(second?.id).toBe(first?.id);
        expect(second).toMatchObject({ modal: 4100, max: 4300, updatedBy: 'b@x.co', source: 'manual', sample: false, unit: 'PKR/40kg', marketId: LAHORE, districtId: 'lahore', currency: 'PKR' });
        expect(await repo.countManualPrices()).toBe(1);
      });
      it('keeps different dates, mandis and crops apart, and stores the unit it was given', async () => {
        await repo.upsertManualPrices([p(), p({ marketDate: '2026-10-10' }), inMultan(), p({ commodityId: 'rice', unit: 'PKR/kg' })], 'a@x.co');
        expect(await repo.countManualPrices()).toBe(4);
        expect(await repo.countManualPrices({ marketDate: '2026-10-11' })).toBe(3);
        expect((await repo.listManualPrices({ commodityId: 'rice' }, page)).items[0]?.unit).toBe('PKR/kg');
      });
      it('returns the saved records from a batch', async () => {
        const saved = await repo.upsertManualPrices([p(), p({ commodityId: 'rice' })], 'a@x.co');
        expect(saved).toHaveLength(2);
        expect(saved.every((r) => r.id.length === 24 && r.updatedAt.endsWith('Z') && r.marketDate === '2026-10-11')).toBe(true);
      });
      it('lists newest first with filters, ranges and paging', async () => {
        await repo.upsertManualPrices([p({ marketDate: '2026-10-09' }), p(), inMultan(), p({ commodityId: 'rice' })], 'a@x.co');
        const all = await repo.listManualPrices({}, page);
        expect(all.total).toBe(4);
        expect(all.items[3]?.marketDate).toBe('2026-10-09');
        expect((await repo.listManualPrices({ commodityId: 'rice' }, page)).total).toBe(1);
        expect((await repo.listManualPrices({ districtId: 'multan' }, page)).total).toBe(1);
        expect((await repo.listManualPrices({ marketId: LAHORE }, page)).total).toBe(3);
        expect((await repo.listManualPrices({ from: '2026-10-10' }, page)).total).toBe(3);
        expect((await repo.listManualPrices({ to: '2026-10-10' }, page)).total).toBe(1);
        const last = await repo.listManualPrices({}, { skip: 3, limit: 3 });
        expect(last.items).toHaveLength(1);
        expect(last.total).toBe(4);
      });
      it('finds the newest manual price per crop and mandi, optionally ignoring old ones', async () => {
        await repo.upsertManualPrices([p({ marketDate: '2026-10-08', modal: 3900, min: 3700 }), p(), inMultan({ marketDate: '2026-08-01' })], 'a@x.co');
        const latest = await repo.latestManualPrices({});
        expect(latest).toHaveLength(2);
        expect(latest.find((r) => r.marketId === LAHORE)).toMatchObject({ marketDate: '2026-10-11', modal: 4000 });
        expect((await repo.latestManualPrices({ from: '2026-10-01' })).map((r) => r.marketId)).toEqual([LAHORE]);
      });
      it('deletes by id once, and only manual rows', async () => {
        const [saved] = await repo.upsertManualPrices([p()], 'a@x.co');
        expect(await repo.deleteManualPrice(saved!.id)).toBe(true);
        expect(await repo.deleteManualPrice(saved!.id)).toBe(false);
        expect(await repo.deleteManualPrice('not-an-id')).toBe(false);
        expect(await repo.countManualPrices()).toBe(0);
      });
      it('reports when prices were last changed', async () => {
        expect(await repo.lastManualUpdate()).toBeNull();
        const [saved] = await repo.upsertManualPrices([p()], 'a@x.co');
        expect(await repo.lastManualUpdate()).toBe(saved?.updatedAt);
      });
    });

    describe('what farmers read', () => {
      it('sees manual prices as real, unsampled data', async () => {
        await repo.upsertManualPrices([p(), p({ marketDate: '2026-10-10', modal: 3950, min: 3750 })], 'a@x.co');
        const found = await repo.findPrices({ districtId: 'lahore' }, page);
        expect(found.total).toBe(2);
        expect(found.rows[0]).toEqual({ commodityId: 'wheat', marketId: LAHORE, districtId: 'lahore', marketDate: '2026-10-11', min: 3800, modal: 4000, max: 4200, unit: 'PKR/40kg', currency: 'PKR', source: 'manual', sample: false });
      });
      it('gets the newest price per crop and mandi, and respects the allowlists', async () => {
        await repo.upsertManualPrices([p({ marketDate: '2026-10-08', modal: 3900, min: 3700 }), p(), inMultan(), p({ commodityId: 'rice' })], 'a@x.co');
        const latest = await repo.latestPrices({});
        expect(latest.map((r) => `${r.commodityId}|${r.marketId}|${r.marketDate}`)).toEqual([`rice|${LAHORE}|2026-10-11`, `wheat|${LAHORE}|2026-10-11`, `wheat|${MULTAN}|2026-10-11`]);
        expect((await repo.latestPrices({ commodityIds: ['wheat'], marketIds: [LAHORE] })).map((r) => r.modal)).toEqual([4000]);
        expect(await repo.latestPrices({ commodityId: 'rice', commodityIds: ['wheat'] })).toEqual([]);
        expect((await repo.findPrices({ marketIds: [MULTAN] }, page)).total).toBe(1);
      });
    });

    describe('imported prices', () => {
      const imported = (over: Partial<ManualPriceRow> = {}) => ({ ...p(over), currency: 'PKR' as const, source: 'AMIS test', sample: false });
      it('adds missing rows only, never changes a saved one, and counts by source', async () => {
        await repo.upsertManualPrices([p()], 'a@x.co');
        expect(await repo.insertMissingPrices([imported({ modal: 1, min: 1, max: 1 }), imported({ marketDate: '2026-10-10' }), inMultan()].map((r) => ({ ...imported(), ...r })))).toBe(2);
        expect(await repo.insertMissingPrices([imported({ marketDate: '2026-10-10', modal: 9 })])).toBe(0);
        expect(await repo.countBySource('AMIS test')).toBe(2);
        const rows = (await repo.findPrices({}, page)).rows;
        expect(rows.find((r) => r.marketId === LAHORE && r.marketDate === '2026-10-11')).toMatchObject({ source: 'manual', modal: 4000 });
        expect(rows.find((r) => r.marketId === LAHORE && r.marketDate === '2026-10-10')).toMatchObject({ source: 'AMIS test', modal: 4000, sample: false });
        // Imported rows are not admin-managed.
        expect((await repo.listManualPrices({}, page)).total).toBe(1);
      });
    });

    describe('crops and mandis', () => {
      it('creates crops once, lists them with price counts, and hides them from farmers', async () => {
        expect(await repo.createCommodity({ id: 'wheat', name: name('Wheat', 'گندم'), unit: 'PKR/40kg', active: true })).toMatchObject({ id: 'wheat', active: true, priceCount: 0 });
        expect(await repo.createCommodity({ id: 'wheat', name: name('Wheat again'), unit: 'PKR/40kg', active: true })).toBeNull();
        await repo.createCommodity({ id: 'sugarcane', name: name('Sugarcane', 'گنا'), unit: 'PKR/40kg', active: true });
        await repo.upsertManualPrices([p(), inMultan()], 'a@x.co');
        const all = await repo.listAllCommodities();
        expect(all.map((c) => [c.id, c.priceCount])).toEqual([['sugarcane', 0], ['wheat', 2]]);
        await repo.updateCommodity('sugarcane', { name: name('Sugar cane', 'گنا'), unit: 'PKR/kg', active: false });
        expect((await repo.listCommodities()).map((c) => c.id)).toEqual(['wheat']);
        expect((await repo.listAllCommodities()).find((c) => c.id === 'sugarcane')).toMatchObject({ name: { en: 'Sugar cane' }, unit: 'PKR/kg', active: false });
        expect(await repo.updateCommodity('nope', { name: name('x'), unit: 'PKR/kg', active: true })).toBeNull();
      });
      it('deletes only crops without prices', async () => {
        await repo.createCommodity({ id: 'wheat', name: name('Wheat'), unit: 'PKR/40kg', active: true });
        await repo.createCommodity({ id: 'barley', name: name('Barley'), unit: 'PKR/40kg', active: true });
        await repo.upsertManualPrices([p()], 'a@x.co');
        expect(await repo.deleteCommodity('wheat')).toBe('in_use');
        expect(await repo.deleteCommodity('barley')).toBe('deleted');
        expect(await repo.deleteCommodity('barley')).toBe('not_found');
      });
      it('creates mandis once, sorts them by district, hides them, and protects their district once prices exist', async () => {
        expect(await repo.createMarket({ id: MULTAN, name: name('Ghalla Mandi'), districtId: 'multan', active: true })).toMatchObject({ id: MULTAN, priceCount: 0 });
        expect(await repo.createMarket({ id: MULTAN, name: name('Same id'), districtId: 'multan', active: true })).toBeNull();
        await repo.createMarket({ id: LAHORE, name: name('Lahore Grain Market'), districtId: 'lahore', active: true });
        expect((await repo.listAllMarkets()).map((m) => m.id)).toEqual([LAHORE, MULTAN]);
        expect((await repo.listMarkets('multan')).map((m) => m.id)).toEqual([MULTAN]);

        await repo.upsertManualPrices([p()], 'a@x.co');
        expect(await repo.updateMarket(LAHORE, { name: name('Moved'), districtId: 'okara', active: true })).toBe('in_use');
        expect(await repo.updateMarket(LAHORE, { name: name('Lahore Main Mandi'), districtId: 'lahore', active: false })).toMatchObject({ name: { en: 'Lahore Main Mandi' }, active: false, priceCount: 1 });
        expect(await repo.updateMarket(MULTAN, { name: name('Ghalla Mandi'), districtId: 'khanewal', active: true })).toMatchObject({ districtId: 'khanewal' });
        expect((await repo.listMarkets()).map((m) => m.id)).toEqual([MULTAN]);
        expect(await repo.updateMarket('nope', { name: name('x'), districtId: 'lahore', active: true })).toBeNull();

        expect(await repo.deleteMarket(LAHORE)).toBe('in_use');
        expect(await repo.deleteMarket(MULTAN)).toBe('deleted');
        expect(await repo.deleteMarket(MULTAN)).toBe('not_found');
      });
    });
  });
}

contract('in memory', async () => {
  const h: Harness = { repo: new InMemoryMandiRepo(emptyData), reset: async () => void (h.repo = new InMemoryMandiRepo(emptyData)) };
  return h;
});

const uri = process.env.TEST_MONGODB_URI;
contract(
  'MongoDB',
  async () => {
    // Only a local or clearly named test database may be emptied by these tests.
    if (!uri || !/test/i.test(uri)) throw new Error('TEST_MONGODB_URI must point at a database whose name contains "test"');
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    await Promise.all([PriceModel.init(), CommodityModel.init(), MarketModel.init()]);
    return {
      repo: new MongoMandiRepo(),
      reset: async () => void (await Promise.all([PriceModel.deleteMany({}), CommodityModel.deleteMany({}), MarketModel.deleteMany({})])),
      close: () => mongoose.disconnect(),
    };
  },
  !uri,
);
