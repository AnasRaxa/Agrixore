import type { AdFilter, AdPatch, AdRecord, FarmerPatch, FarmerRecord, MarketRepo } from './repo';

const copyAd = (a: AdRecord): AdRecord => ({ ...a, photoIds: [...a.photoIds], reports: a.reports.map((r) => ({ ...r })) });

/** Used without a database (local development, tests). Same behaviour as the Mongo repo. */
export class InMemoryMarketRepo implements MarketRepo {
  private farmers: FarmerRecord[] = [];
  private ads: AdRecord[] = [];
  private photos = new Map<string, Buffer>();
  private seq = 0;
  private nextId = () => (++this.seq).toString(16).padStart(24, '0');

  async createFarmer(f: Omit<FarmerRecord, 'id'>): Promise<FarmerRecord | null> {
    if (this.farmers.some((x) => x.phone === f.phone)) return null;
    const rec = { ...f, id: this.nextId() };
    this.farmers.push(rec);
    return { ...rec };
  }
  async farmerByPhone(phone: string) {
    const f = this.farmers.find((x) => x.phone === phone);
    return f ? { ...f } : null;
  }
  async farmerById(id: string) {
    const f = this.farmers.find((x) => x.id === id);
    return f ? { ...f } : null;
  }
  async farmersByIds(ids: string[]) {
    return this.farmers.filter((f) => ids.includes(f.id)).map((f) => ({ ...f }));
  }
  async listFarmers() {
    return [...this.farmers].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id)).map((f) => ({ ...f }));
  }
  async updateFarmer(id: string, patch: FarmerPatch) {
    const f = this.farmers.find((x) => x.id === id);
    if (!f) return null;
    Object.assign(f, patch);
    return { ...f };
  }
  async deleteFarmer(id: string) {
    const before = this.farmers.length;
    this.farmers = this.farmers.filter((f) => f.id !== id);
    return this.farmers.length < before;
  }

  async createAd(a: Omit<AdRecord, 'id'>): Promise<AdRecord> {
    const rec = copyAd({ ...a, id: this.nextId() } as AdRecord);
    if (!rec.place) delete rec.place;
    if (!rec.rejectReason) delete rec.rejectReason;
    this.ads.push(rec);
    return copyAd(rec);
  }
  async adById(id: string) {
    const a = this.ads.find((x) => x.id === id);
    return a ? copyAd(a) : null;
  }
  async updateAd(id: string, patch: AdPatch) {
    const a = this.ads.find((x) => x.id === id);
    if (!a) return null;
    const { place, rejectReason, ...rest } = patch;
    Object.assign(a, rest);
    if (place !== undefined) {
      if (place === null) delete a.place;
      else a.place = place;
    }
    if (rejectReason !== undefined) {
      if (rejectReason === null) delete a.rejectReason;
      else a.rejectReason = rejectReason;
    }
    if (patch.photoIds) a.photoIds = [...patch.photoIds];
    if (patch.reports) a.reports = patch.reports.map((r) => ({ ...r }));
    return copyAd(a);
  }
  async deleteAd(id: string) {
    const before = this.ads.length;
    this.ads = this.ads.filter((a) => a.id !== id);
    return this.ads.length < before;
  }
  async listAds(filter: AdFilter, limit?: number) {
    const at = filter.visibleAt;
    const rows = this.ads.filter(
      (a) =>
        (!filter.sellerId || a.sellerId === filter.sellerId) &&
        (!filter.status || a.status === filter.status) &&
        (!filter.reported || a.reports.length > 0) &&
        (!at || (a.status === 'live' && !a.hidden && a.expiresAt !== null && a.expiresAt > at)),
    );
    rows.sort(at ? (a, b) => (b.expiresAt?.getTime() ?? 0) - (a.expiresAt?.getTime() ?? 0) || b.id.localeCompare(a.id) : (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime() || b.id.localeCompare(a.id));
    return rows.slice(0, limit ?? rows.length).map(copyAd);
  }
  async countOpenAds(sellerId: string) {
    return this.ads.filter((a) => a.sellerId === sellerId && (a.status === 'pending' || a.status === 'live')).length;
  }

  async savePhoto(id: string, _ownerId: string, data: Buffer) {
    this.photos.set(id, Buffer.from(data));
  }
  async photo(id: string) {
    return this.photos.get(id) ?? null;
  }
  async deletePhotos(ids: string[]) {
    for (const id of ids) this.photos.delete(id);
  }
}
