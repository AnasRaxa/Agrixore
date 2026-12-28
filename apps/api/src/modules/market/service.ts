import { randomBytes, randomInt } from 'node:crypto';
import {
  AD_LIMITS, AUTO_HIDE_REPORTS,
  type AdContactDto, type AdDto, type AdInput, type AdminAdDto, type AdminFarmerDto, type AdStatus, type FarmerAccountDto, type MyAdDto, type ReportReason, type SessionDto,
} from '@agrixore/shared';
import { cleanJpeg } from '../../lib/jpeg';
import { AppError } from '../../lib/errors';
import { dummyHash, hashPassword, verifyPassword } from '../../lib/password';
import type { FarmerSessions } from '../../lib/session';
import { notFoundError, unauthorized, validationFailed } from '../admin/errors';
import { MAX_PUBLIC_ADS, type AdRecord, type FarmerRecord, type MarketRepo } from './repo';
import type { ADMIN_AD_VIEWS } from './schema';

const DAY_MS = 86_400_000;
const adGone = () => notFoundError('That ad was not found. It may have been sold or removed.');
const notAllowed = (message: string) => new AppError(409, 'NOT_ALLOWED', message);

export const statusOf = (a: AdRecord, now: Date): AdStatus => (a.status === 'live' && (!a.expiresAt || a.expiresAt <= now) ? 'expired' : a.status);

const adInputOf = (a: AdRecord): AdInput => ({
  category: a.category, kind: a.kind, title: a.title, description: a.description, price: a.price, priceUnit: a.priceUnit, negotiable: a.negotiable,
  districtId: a.districtId, ...(a.place ? { place: a.place } : {}), whatsapp: a.whatsapp,
});

const toAccount = (f: FarmerRecord): FarmerAccountDto => ({ id: f.id, phone: f.phone, name: f.name, districtId: f.districtId, createdAt: f.createdAt.toISOString() });

/** The farmer-facing ad. Only called for visible ads, which always have postedAt and expiresAt. */
const toPublic = (a: AdRecord, sellerName: string): AdDto => ({
  ...adInputOf(a), id: a.id, photoIds: [...a.photoIds], sellerName,
  postedAt: (a.postedAt ?? a.createdAt).toISOString(), expiresAt: (a.expiresAt ?? a.createdAt).toISOString(),
});

const toMine = (a: AdRecord, now: Date): MyAdDto => ({
  ...adInputOf(a), id: a.id, photoIds: [...a.photoIds], status: statusOf(a, now),
  postedAt: a.postedAt?.toISOString() ?? null, expiresAt: a.expiresAt?.toISOString() ?? null,
  ...(a.rejectReason ? { rejectReason: a.rejectReason } : {}), hiddenForReview: a.hidden,
  createdAt: a.createdAt.toISOString(), updatedAt: a.updatedAt.toISOString(),
});

/** Readable temporary passwords: no 0/O or 1/l/I to confuse on the phone. */
const TEMP_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const tempPassword = () => Array.from({ length: 10 }, () => TEMP_ALPHABET[randomInt(TEMP_ALPHABET.length)]).join('');

export interface MarketOptions {
  now?: () => Date;
  /** Lower scrypt cost for tests only. */
  passwordCost?: { N: number; r: number; p: number };
}

/** Marketplace: farmer accounts, ads with photos, reports, and the admin's checks. */
export class MarketService {
  private readonly now: () => Date;
  private readonly cost?: { N: number; r: number; p: number };
  /** Other modules (the Kisan Community) that keep content written by a farmer. */
  private readonly accountHooks: Array<(farmerId: string) => Promise<void>> = [];

  constructor(
    private readonly repo: MarketRepo,
    private readonly sessions: FarmerSessions,
    opts: MarketOptions = {},
  ) {
    this.now = opts.now ?? (() => new Date());
    this.cost = opts.passwordCost;
  }

  /** Runs `fn` when a farmer deletes their account, before the account itself is removed. */
  onAccountDeleted(fn: (farmerId: string) => Promise<void>): void {
    this.accountHooks.push(fn);
  }

  // ---------------------------------------------------------------- accounts

  async signUp(input: { phone: string; password: string; name: string; districtId: string }): Promise<SessionDto> {
    const farmer = await this.repo.createFarmer({
      phone: input.phone, name: input.name, districtId: input.districtId, passwordHash: await hashPassword(input.password, this.cost),
      blocked: false, sessionVersion: 0, createdAt: this.now(), lastLoginAt: this.now(),
    });
    if (!farmer) throw new AppError(409, 'PHONE_TAKEN', 'This phone number already has an account. Sign in instead.');
    return { token: await this.sessions.issue(farmer.id, farmer.sessionVersion), account: toAccount(farmer) };
  }

  async signIn(phone: string, password: string): Promise<SessionDto> {
    const farmer = await this.repo.farmerByPhone(phone);
    // Always check some hash, so an unknown number takes as long as a wrong password.
    const ok = await verifyPassword(password, farmer?.passwordHash ?? (await dummyHash()));
    if (!farmer || !ok) throw new AppError(401, 'INVALID_CREDENTIALS', 'The phone number or password is not correct.');
    if (farmer.blocked) throw new AppError(403, 'ACCOUNT_BLOCKED', 'This account has been blocked.');
    await this.repo.updateFarmer(farmer.id, { lastLoginAt: this.now() });
    return { token: await this.sessions.issue(farmer.id, farmer.sessionVersion), account: toAccount(farmer) };
  }

  /** The signed-in farmer for a token, or null (bad or old token, deleted or blocked account). */
  async authenticate(token: string | undefined): Promise<FarmerRecord | null> {
    if (!token) return null;
    const s = await this.sessions.verify(token);
    if (!s) return null;
    const farmer = await this.repo.farmerById(s.id);
    return farmer && !farmer.blocked && farmer.sessionVersion === s.version ? farmer : null;
  }

  account(f: FarmerRecord): FarmerAccountDto {
    return toAccount(f);
  }

  async updateProfile(f: FarmerRecord, input: { name: string; districtId: string }): Promise<FarmerAccountDto> {
    const saved = await this.repo.updateFarmer(f.id, input);
    if (!saved) throw unauthorized();
    return toAccount(saved);
  }

  /** Deletes the account, every ad of it and their photos. Needs the password, so a borrowed phone cannot do it by accident. */
  async deleteAccount(f: FarmerRecord, password: string): Promise<void> {
    if (!(await verifyPassword(password, f.passwordHash))) throw new AppError(401, 'INVALID_CREDENTIALS', 'The password is not correct.');
    for (const ad of await this.repo.listAds({ sellerId: f.id })) await this.removeAd(ad);
    for (const hook of this.accountHooks) await hook(f.id);
    await this.repo.deleteFarmer(f.id);
  }

  // ---------------------------------------------------------------- browsing

  /** What phones download. Sorting by distance happens on the phone, so the server never learns where a buyer is. */
  async listPublic(): Promise<AdDto[]> {
    const ads = await this.repo.listAds({ visibleAt: this.now() }, MAX_PUBLIC_ADS);
    const sellers = await this.sellers(ads);
    return ads.flatMap((a) => {
      const s = sellers.get(a.sellerId);
      return s && !s.blocked ? [toPublic(a, s.name)] : [];
    });
  }

  async getPublic(id: string): Promise<AdDto> {
    const { ad, seller } = await this.visible(id);
    return toPublic(ad, seller.name);
  }

  /** The seller's number, only for a visible ad and only when a buyer asks for it. */
  async contact(id: string): Promise<AdContactDto> {
    const { ad, seller } = await this.visible(id);
    return { phone: seller.phone, whatsapp: ad.whatsapp };
  }

  async photo(id: string): Promise<Buffer | null> {
    return this.repo.photo(id);
  }

  async report(f: FarmerRecord, id: string, reason: ReportReason, note?: string): Promise<void> {
    const { ad } = await this.visible(id);
    if (ad.sellerId === f.id) throw notAllowed('You cannot report your own ad.');
    if (ad.reports.some((r) => r.farmerId === f.id)) return; // one report per farmer; reporting again changes nothing
    const reports = [...ad.reports, { farmerId: f.id, reason, ...(note ? { note } : {}), at: this.now() }];
    await this.repo.updateAd(ad.id, { reports, hidden: ad.hidden || reports.length >= AUTO_HIDE_REPORTS });
  }

  // ---------------------------------------------------------------- the seller's own ads

  async myAds(f: FarmerRecord): Promise<MyAdDto[]> {
    const now = this.now();
    return (await this.repo.listAds({ sellerId: f.id })).map((a) => toMine(a, now));
  }

  async createAd(f: FarmerRecord, input: AdInput, photos: Buffer[]): Promise<MyAdDto> {
    if ((await this.repo.countOpenAds(f.id)) >= AD_LIMITS.openAdsPerFarmer) {
      throw new AppError(409, 'TOO_MANY_ADS', `You can have up to ${AD_LIMITS.openAdsPerFarmer} ads at a time. Close or delete an old ad first.`);
    }
    const cleaned = this.checkPhotos(photos, 'photos');
    const photoIds = await this.storePhotos(f.id, cleaned);
    const now = this.now();
    const ad = await this.repo.createAd({
      ...input, sellerId: f.id, photoIds, status: 'pending', reports: [], hidden: false, createdAt: now, updatedAt: now, postedAt: null, expiresAt: null,
    });
    return toMine(ad, now);
  }

  /** Any change sends the ad back to the admin, so nothing reaches farmers unchecked. */
  async updateAd(f: FarmerRecord, id: string, input: AdInput, keepPhotoIds: string[], newPhotos: Buffer[]): Promise<MyAdDto> {
    const ad = await this.own(f, id);
    if (ad.status === 'closed') throw notAllowed('This ad is closed. Post a new ad instead.');
    if (keepPhotoIds.some((p) => !ad.photoIds.includes(p))) throw validationFailed([{ path: 'keepPhotoIds', message: 'Unknown photo' }]);
    const cleaned = this.checkPhotos(newPhotos, 'newPhotos');
    const added = await this.storePhotos(f.id, cleaned);
    const now = this.now();
    const saved = await this.repo.updateAd(ad.id, {
      ...input, place: input.place ?? null, photoIds: [...keepPhotoIds, ...added], status: 'pending', rejectReason: null, updatedAt: now,
    });
    await this.repo.deletePhotos(ad.photoIds.filter((p) => !keepPhotoIds.includes(p)));
    if (!saved) throw adGone();
    return toMine(saved, now);
  }

  /** Sold or finished: farmers no longer see it. */
  async closeAd(f: FarmerRecord, id: string): Promise<MyAdDto> {
    const ad = await this.own(f, id);
    if (ad.status === 'rejected') throw notAllowed('This ad was not approved. Edit it or delete it.');
    const saved = await this.repo.updateAd(ad.id, { status: 'closed', updatedAt: this.now() });
    if (!saved) throw adGone();
    return toMine(saved, this.now());
  }

  /** Shows an approved ad for another full period (also an expired or closed one). */
  async renewAd(f: FarmerRecord, id: string): Promise<MyAdDto> {
    const ad = await this.own(f, id);
    if (!(ad.status === 'live' || (ad.status === 'closed' && ad.postedAt))) throw notAllowed('Only approved ads can be renewed.');
    if ((ad.status === 'closed') && (await this.repo.countOpenAds(f.id)) >= AD_LIMITS.openAdsPerFarmer) {
      throw new AppError(409, 'TOO_MANY_ADS', `You can have up to ${AD_LIMITS.openAdsPerFarmer} ads at a time. Close or delete an old ad first.`);
    }
    const now = this.now();
    const saved = await this.repo.updateAd(ad.id, { status: 'live', expiresAt: new Date(now.getTime() + AD_LIMITS.liveDays * DAY_MS), updatedAt: now });
    if (!saved) throw adGone();
    return toMine(saved, now);
  }

  async deleteAd(f: FarmerRecord, id: string): Promise<void> {
    await this.removeAd(await this.own(f, id));
  }

  // ---------------------------------------------------------------- admin

  async adminAds(view: (typeof ADMIN_AD_VIEWS)[number]): Promise<AdminAdDto[]> {
    const now = this.now();
    let ads: AdRecord[];
    if (view === 'reported') ads = await this.repo.listAds({ reported: true });
    else if (view === 'all') ads = await this.repo.listAds({});
    else ads = await this.repo.listAds({ status: view });
    // Oldest first in the queue, so ads are checked in the order they were sent.
    if (view === 'pending') ads.reverse();
    if (view === 'live') ads = ads.filter((a) => statusOf(a, now) === 'live');
    const sellers = await this.sellers(ads);
    return ads.map((a) => {
      const s = sellers.get(a.sellerId);
      return {
        ...toMine(a, now), sellerId: a.sellerId, sellerName: s?.name ?? '(deleted account)', sellerPhone: s?.phone ?? '', sellerBlocked: s?.blocked ?? false,
        reports: a.reports.map((r) => ({ reason: r.reason, ...(r.note ? { note: r.note } : {}), at: r.at.toISOString() })),
      };
    });
  }

  /** Approves a waiting ad, or keeps a reported one (its reports are cleared). */
  async approve(id: string): Promise<void> {
    const ad = await this.repo.adById(id);
    if (!ad) throw adGone();
    if (ad.status === 'closed') throw notAllowed('The seller closed this ad.');
    const now = this.now();
    const stillLive = ad.status === 'live' && ad.expiresAt && ad.expiresAt > now;
    await this.repo.updateAd(id, {
      status: 'live', rejectReason: null, reports: [], hidden: false, postedAt: ad.postedAt ?? now,
      expiresAt: stillLive ? ad.expiresAt : new Date(now.getTime() + AD_LIMITS.liveDays * DAY_MS), updatedAt: now,
    });
  }

  async reject(id: string, reason: string): Promise<void> {
    const ad = await this.repo.adById(id);
    if (!ad) throw adGone();
    if (ad.status === 'closed') throw notAllowed('The seller closed this ad.');
    await this.repo.updateAd(id, { status: 'rejected', rejectReason: reason, hidden: false, updatedAt: this.now() });
  }

  async adminDelete(id: string): Promise<void> {
    const ad = await this.repo.adById(id);
    if (!ad) throw adGone();
    await this.removeAd(ad);
  }

  async listFarmers(): Promise<AdminFarmerDto[]> {
    const farmers = await this.repo.listFarmers();
    return Promise.all(
      farmers.map(async (f) => ({ ...toAccount(f), blocked: f.blocked, openAds: await this.repo.countOpenAds(f.id), lastLoginAt: f.lastLoginAt?.toISOString() ?? null })),
    );
  }

  /** A blocked farmer is signed out everywhere, cannot sign in, and their ads are hidden. */
  async setBlocked(id: string, blocked: boolean): Promise<void> {
    const f = await this.repo.farmerById(id);
    if (!f) throw notFoundError('That farmer account was not found.');
    await this.repo.updateFarmer(id, { blocked, sessionVersion: blocked ? f.sessionVersion + 1 : f.sessionVersion });
  }

  /** For a farmer who forgot their password (there is no SMS yet). Ends their other sign-ins. Returns the new password once. */
  async resetPassword(id: string): Promise<{ password: string }> {
    const f = await this.repo.farmerById(id);
    if (!f) throw notFoundError('That farmer account was not found.');
    const password = tempPassword();
    await this.repo.updateFarmer(id, { passwordHash: await hashPassword(password, this.cost), sessionVersion: f.sessionVersion + 1 });
    return { password };
  }

  // ---------------------------------------------------------------- helpers

  private async sellers(ads: AdRecord[]): Promise<Map<string, FarmerRecord>> {
    const ids = [...new Set(ads.map((a) => a.sellerId))];
    return new Map((await this.repo.farmersByIds(ids)).map((f) => [f.id, f]));
  }

  private async visible(id: string): Promise<{ ad: AdRecord; seller: FarmerRecord }> {
    const ad = await this.repo.adById(id);
    if (!ad || ad.hidden || statusOf(ad, this.now()) !== 'live') throw adGone();
    const seller = await this.repo.farmerById(ad.sellerId);
    if (!seller || seller.blocked) throw adGone();
    return { ad, seller };
  }

  private async own(f: FarmerRecord, id: string): Promise<AdRecord> {
    const ad = await this.repo.adById(id);
    if (!ad || ad.sellerId !== f.id) throw adGone();
    return ad;
  }

  private async removeAd(ad: AdRecord): Promise<void> {
    await this.repo.deleteAd(ad.id);
    await this.repo.deletePhotos(ad.photoIds);
  }

  private checkPhotos(photos: Buffer[], path: string): Buffer[] {
    const problems: Array<{ path: string; message: string }> = [];
    const cleaned = photos.map((p, i) => {
      const jpeg = cleanJpeg(p);
      if (!jpeg) problems.push({ path: `${path}.${i}`, message: 'The photo could not be read. Choose another photo.' });
      else if (jpeg.data.length > AD_LIMITS.photoBytes || Math.max(jpeg.width, jpeg.height) > AD_LIMITS.photoSide) problems.push({ path: `${path}.${i}`, message: 'The photo is too large.' });
      return jpeg?.data ?? Buffer.alloc(0);
    });
    if (problems.length) throw validationFailed(problems);
    return cleaned;
  }

  private async storePhotos(ownerId: string, photos: Buffer[]): Promise<string[]> {
    const ids: string[] = [];
    for (const data of photos) {
      const id = randomBytes(16).toString('hex');
      await this.repo.savePhoto(id, ownerId, data, this.now());
      ids.push(id);
    }
    return ids;
  }
}
