import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { InMemoryMarketRepo } from './inMemoryRepo';
import { AdModel, AdPhotoModel, FarmerModel, MongoMarketRepo } from './mongoRepo';
import type { AdRecord, FarmerRecord, MarketRepo } from './repo';

const t = (iso: string) => new Date(iso);
const farmer = (over: Partial<FarmerRecord> = {}): Omit<FarmerRecord, 'id'> => ({
  phone: '+923001234567', name: 'Test Farmer', districtId: 'vehari', passwordHash: 'scrypt$x', blocked: false, sessionVersion: 0,
  createdAt: t('2026-10-01T05:00:00Z'), lastLoginAt: null, ...over,
});
/** Test text only. Not a real ad. */
const ad = (sellerId: string, over: Partial<AdRecord> = {}): Omit<AdRecord, 'id'> => ({
  sellerId, category: 'seeds', kind: 'sale', title: 'Test seed', description: '', price: 1000, priceUnit: 'bag', negotiable: false, districtId: 'vehari',
  whatsapp: false, photoIds: ['a'.repeat(32)], status: 'pending', reports: [], hidden: false,
  createdAt: t('2026-10-01T05:00:00Z'), updatedAt: t('2026-10-01T05:00:00Z'), postedAt: null, expiresAt: null, ...over,
});

function contract(label: string, make: () => Promise<{ repo: () => MarketRepo; reset: () => Promise<void>; close?: () => Promise<void> }>, skip = false) {
  describe.skipIf(skip)(`market repo contract: ${label}`, () => {
    let h: Awaited<ReturnType<typeof make>>;
    beforeAll(async () => {
      h = await make();
    });
    beforeEach(async () => h.reset());
    afterAll(() => h.close?.());

    it('creates farmers with unique phone numbers and finds them', async () => {
      const f = await h.repo().createFarmer(farmer());
      expect(f?.id).toMatch(/^[a-f0-9]{24}$/);
      expect(await h.repo().createFarmer(farmer({ name: 'Other' }))).toBeNull();
      expect((await h.repo().farmerByPhone('+923001234567'))?.id).toBe(f?.id);
      expect((await h.repo().farmerById(f?.id ?? ''))?.name).toBe('Test Farmer');
      expect(await h.repo().farmerById('nope')).toBeNull();
      const g = await h.repo().createFarmer(farmer({ phone: '+923111234567', createdAt: t('2026-10-02T05:00:00Z') }));
      expect((await h.repo().listFarmers()).map((x) => x.id)).toEqual([g?.id, f?.id]);
      expect((await h.repo().farmersByIds([f?.id ?? '', 'bad'])).map((x) => x.id)).toEqual([f?.id]);
    });
    it('updates and deletes farmers', async () => {
      const f = await h.repo().createFarmer(farmer());
      const id = f?.id ?? '';
      expect(await h.repo().updateFarmer(id, { blocked: true, sessionVersion: 1, lastLoginAt: t('2026-10-03T05:00:00Z') })).toMatchObject({ blocked: true, sessionVersion: 1 });
      expect((await h.repo().farmerById(id))?.lastLoginAt?.toISOString()).toBe('2026-10-03T05:00:00.000Z');
      expect(await h.repo().deleteFarmer(id)).toBe(true);
      expect(await h.repo().deleteFarmer(id)).toBe(false);
    });
    it('stores ads, removes optional fields with null, and keeps reports', async () => {
      const seller = (await h.repo().createFarmer(farmer()))?.id ?? '';
      const a = await h.repo().createAd(ad(seller, { place: 'Test village' }));
      expect(a).toMatchObject({ sellerId: seller, place: 'Test village', status: 'pending', photoIds: ['a'.repeat(32)] });
      const u = await h.repo().updateAd(a.id, {
        place: null, rejectReason: 'Test reason', status: 'rejected',
        reports: [{ farmerId: 'f1', reason: 'scam', note: 'n', at: t('2026-10-02T05:00:00Z') }], updatedAt: t('2026-10-02T05:00:00Z'),
      });
      expect(u?.place).toBeUndefined();
      expect(u).toMatchObject({ rejectReason: 'Test reason', status: 'rejected', reports: [{ farmerId: 'f1', reason: 'scam', note: 'n' }] });
      const v = await h.repo().updateAd(a.id, { rejectReason: null });
      expect(v?.rejectReason).toBeUndefined();
      expect(await h.repo().updateAd('f'.repeat(24), { title: 'x' })).toBeNull();
      expect(await h.repo().deleteAd(a.id)).toBe(true);
      expect(await h.repo().adById(a.id)).toBeNull();
    });
    it('lists only visible ads for farmers, most recently approved first, and filters for the dashboard', async () => {
      const seller = (await h.repo().createFarmer(farmer()))?.id ?? '';
      const now = t('2026-10-10T05:00:00Z');
      const live = (exp: string, over: Partial<AdRecord> = {}) => h.repo().createAd(ad(seller, { status: 'live', postedAt: t('2026-10-01T05:00:00Z'), expiresAt: t(exp), ...over }));
      const older = await live('2026-10-20T00:00:00Z');
      const newer = await live('2026-10-30T00:00:00Z', { updatedAt: t('2026-10-01T04:00:00Z') });
      await live('2026-10-05T00:00:00Z'); // expired
      await live('2026-10-30T00:00:00Z', { hidden: true, reports: [{ farmerId: 'x', reason: 'scam', at: now }] });
      await h.repo().createAd(ad(seller)); // pending
      expect((await h.repo().listAds({ visibleAt: now })).map((a) => a.id)).toEqual([newer.id, older.id]);
      expect(await h.repo().listAds({ visibleAt: now }, 1)).toHaveLength(1);
      expect(await h.repo().listAds({ status: 'pending' })).toHaveLength(1);
      expect(await h.repo().listAds({ reported: true })).toHaveLength(1);
      expect(await h.repo().listAds({ sellerId: seller })).toHaveLength(5);
      expect(await h.repo().listAds({ sellerId: 'nope' })).toHaveLength(0);
      expect(await h.repo().countOpenAds(seller)).toBe(5);
    });
    it('stores, returns and deletes photos', async () => {
      const id = 'b'.repeat(32);
      await h.repo().savePhoto(id, 'owner', Buffer.from([0xff, 0xd8, 1, 2, 3]), t('2026-10-01T05:00:00Z'));
      expect([...((await h.repo().photo(id)) ?? [])]).toEqual([0xff, 0xd8, 1, 2, 3]);
      await h.repo().deletePhotos([id]);
      expect(await h.repo().photo(id)).toBeNull();
    });
  });
}

contract('in memory', async () => {
  let repo = new InMemoryMarketRepo();
  return { repo: () => repo, reset: async () => void (repo = new InMemoryMarketRepo()) };
});

const uri = process.env.TEST_MONGODB_URI;
contract(
  'MongoDB',
  async () => {
    if (!uri || !/test/i.test(uri)) throw new Error('TEST_MONGODB_URI must point at a database whose name contains "test"');
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    await Promise.all([FarmerModel.init(), AdModel.init(), AdPhotoModel.init()]);
    const repo = new MongoMarketRepo();
    return {
      repo: () => repo,
      reset: async () => void (await Promise.all([FarmerModel.deleteMany({}), AdModel.deleteMany({}), AdPhotoModel.deleteMany({})])),
      close: () => mongoose.disconnect(),
    };
  },
  !uri,
);
