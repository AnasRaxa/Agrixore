import type { AdContactDto, AdDto, FarmerAccountDto, MyAdDto } from '@agrixore/shared';
import { db, type AccountRecord } from './db';

/** The marketplace sign-in kept on this phone. */
export const accountRepo = {
  get: (): Promise<AccountRecord | undefined> => db.account.get('me'),
  save: (token: string, account: FarmerAccountDto) => db.account.put({ key: 'me', token, account, savedAt: Date.now() }),
  /** Keeps the sign-in, updates the name or district. */
  async updateAccount(account: FarmerAccountDto) {
    await db.account.update('me', { account });
  },
  /** Signing out also forgets the seller's own ads, and which community posts this farmer liked, on this phone. */
  async clear() {
    await db.transaction('rw', db.account, db.marketCache, db.communityCache, async () => {
      await db.account.delete('me');
      await db.marketCache.delete('mine');
      await db.communityCache.where('key').startsWith('post:').delete();
    });
  },
};

/** Marketplace ads as last downloaded, for offline reading. */
export const marketCacheRepo = {
  async ads(): Promise<{ ads: AdDto[]; fetchedAt: number } | undefined> {
    const r = await db.marketCache.get('ads');
    return r?.ads ? { ads: r.ads, fetchedAt: r.fetchedAt } : undefined;
  },
  putAds: (ads: AdDto[]) => db.marketCache.put({ key: 'ads', ads, fetchedAt: Date.now() }),
  async mine(): Promise<{ mine: MyAdDto[]; fetchedAt: number } | undefined> {
    const r = await db.marketCache.get('mine');
    return r?.mine ? { mine: r.mine, fetchedAt: r.fetchedAt } : undefined;
  },
  putMine: (mine: MyAdDto[]) => db.marketCache.put({ key: 'mine', mine, fetchedAt: Date.now() }),
  async contact(adId: string): Promise<AdContactDto | undefined> {
    return (await db.marketCache.get('contacts'))?.contacts?.[adId];
  },
  /** Remembers a number the buyer opened, so it still works offline. */
  async putContact(adId: string, contact: AdContactDto) {
    await db.transaction('rw', db.marketCache, async () => {
      const contacts = (await db.marketCache.get('contacts'))?.contacts ?? {};
      await db.marketCache.put({ key: 'contacts', contacts: { ...contacts, [adId]: contact }, fetchedAt: Date.now() });
    });
  },
};
