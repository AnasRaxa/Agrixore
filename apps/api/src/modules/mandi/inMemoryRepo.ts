import { MANUAL_SOURCE } from '@agrixore/shared';
import type { AdminCommodityDto, AdminMarketDto, AdminPriceDto, CommodityDto, MandiPriceDto, MarketDto } from '@agrixore/shared';
import type { AdminPriceFilter, CommodityRecord, DeleteResult, MandiAdminRepo, MandiCatalogRepo, ManualPriceRow, MarketRecord } from '../admin/priceRepo';
import type { MandiData } from './seed';
import type { MandiImportRepo, MandiRepo, PriceQuery } from './repo';

interface ManualMeta { id: string; updatedBy: string; updatedAt: string }
const rowKey = (p: Pick<MandiPriceDto, 'commodityId' | 'marketId' | 'marketDate'>) => `${p.commodityId}|${p.marketId}|${p.marketDate}`;
const byEnglishName = (a: { name: { en: string }; id: string }, b: { name: { en: string }; id: string }) => a.name.en.localeCompare(b.name.en) || a.id.localeCompare(b.id);

/** Used when no database is configured (local development, tests). Same behaviour as the Mongo repo. */
export class InMemoryMandiRepo implements MandiRepo, MandiAdminRepo, MandiCatalogRepo, MandiImportRepo {
  private commodities: CommodityRecord[];
  private markets: MarketRecord[];
  private prices: MandiPriceDto[];
  /** Who saved each manually entered row, and when. */
  private readonly manual = new Map<string, ManualMeta>();
  private seq = 0;

  constructor(data: MandiData, private readonly now: () => Date = () => new Date()) {
    // Copies, so changes never touch the caller's data.
    this.commodities = data.commodities.map((c) => ({ ...c, active: true }));
    this.markets = data.markets.map((m) => ({ ...m, active: true }));
    this.prices = [...data.prices];
  }

  async listCommodities(): Promise<CommodityDto[]> {
    return this.commodities.filter((c) => c.active).sort((a, b) => a.id.localeCompare(b.id)).map(({ id, name, unit }) => ({ id, name, unit }));
  }

  async listMarkets(districtId?: string): Promise<MarketDto[]> {
    return this.markets
      .filter((m) => m.active && (!districtId || m.districtId === districtId))
      .sort((a, b) => a.id.localeCompare(b.id))
      .map(({ id, name, districtId: d }) => ({ id, name, districtId: d }));
  }

  async findPrices(query: PriceQuery, page: { skip: number; limit: number }) {
    const all = this.filter(query).sort(byNewestThenKey);
    return { rows: all.slice(page.skip, page.skip + page.limit), total: all.length };
  }

  async latestPrices(query: PriceQuery) {
    const latest = new Map<string, MandiPriceDto>();
    for (const row of this.filter(query).sort(byNewestThenKey)) {
      const key = `${row.commodityId}|${row.marketId}`;
      if (!latest.has(key)) latest.set(key, row); // rows are newest first, so the first one wins
    }
    return [...latest.values()].sort((a, b) => a.commodityId.localeCompare(b.commodityId) || a.marketId.localeCompare(b.marketId));
  }

  async ping() {
    return true;
  }

  // ---- catalog: crops and mandis

  async listAllCommodities(): Promise<AdminCommodityDto[]> {
    return this.commodities.map((c) => this.commodityDto(c)).sort(byEnglishName);
  }

  async createCommodity(c: CommodityRecord) {
    if (this.commodities.some((x) => x.id === c.id)) return null;
    this.commodities.push({ ...c });
    return this.commodityDto(c);
  }

  async updateCommodity(id: string, c: Omit<CommodityRecord, 'id'>) {
    const at = this.commodities.findIndex((x) => x.id === id);
    if (at < 0) return null;
    const next = { ...c, id };
    this.commodities[at] = next;
    return this.commodityDto(next);
  }

  async deleteCommodity(id: string): Promise<DeleteResult> {
    if (!this.commodities.some((c) => c.id === id)) return 'not_found';
    if (this.prices.some((p) => p.commodityId === id)) return 'in_use';
    this.commodities = this.commodities.filter((c) => c.id !== id);
    return 'deleted';
  }

  async listAllMarkets(): Promise<AdminMarketDto[]> {
    return this.markets.map((m) => this.marketDto(m)).sort((a, b) => a.districtId.localeCompare(b.districtId) || byEnglishName(a, b));
  }

  async createMarket(m: MarketRecord) {
    if (this.markets.some((x) => x.id === m.id)) return null;
    this.markets.push({ ...m });
    return this.marketDto(m);
  }

  async updateMarket(id: string, m: Omit<MarketRecord, 'id'>) {
    const at = this.markets.findIndex((x) => x.id === id);
    const current = this.markets[at];
    if (!current) return null;
    if (current.districtId !== m.districtId && this.prices.some((p) => p.marketId === id)) return 'in_use' as const;
    const next = { ...m, id };
    this.markets[at] = next;
    return this.marketDto(next);
  }

  async deleteMarket(id: string): Promise<DeleteResult> {
    if (!this.markets.some((m) => m.id === id)) return 'not_found';
    if (this.prices.some((p) => p.marketId === id)) return 'in_use';
    this.markets = this.markets.filter((m) => m.id !== id);
    return 'deleted';
  }

  private commodityDto(c: CommodityRecord): AdminCommodityDto {
    return { id: c.id, name: c.name, unit: c.unit, active: c.active, priceCount: this.prices.filter((p) => p.commodityId === c.id).length };
  }

  private marketDto(m: MarketRecord): AdminMarketDto {
    return { id: m.id, name: m.name, districtId: m.districtId, active: m.active, priceCount: this.prices.filter((p) => p.marketId === m.id).length };
  }

  // ---- imported prices (from a published source)

  async countBySource(source: string): Promise<number> {
    return this.prices.filter((p) => p.source === source).length;
  }

  async insertMissingPrices(rows: MandiPriceDto[]): Promise<number> {
    let added = 0;
    for (const row of rows) {
      if (this.prices.some((p) => rowKey(p) === rowKey(row))) continue;
      this.prices.push({ ...row });
      added += 1;
    }
    return added;
  }

  // ---- write side: manual prices entered by an admin

  async upsertManualPrices(inputs: ManualPriceRow[], editor: string): Promise<AdminPriceDto[]> {
    return inputs.map((input) => {
      const row: MandiPriceDto = {
        commodityId: input.commodityId, marketId: input.marketId, districtId: input.districtId, marketDate: input.marketDate,
        min: input.min, modal: input.modal, max: input.max, unit: input.unit, currency: 'PKR', source: MANUAL_SOURCE, sample: false,
      };
      const key = rowKey(row);
      const at = this.prices.findIndex((p) => rowKey(p) === key);
      if (at >= 0) this.prices[at] = row;
      else this.prices.push(row);
      const meta: ManualMeta = { id: this.manual.get(key)?.id ?? (++this.seq).toString(16).padStart(24, '0'), updatedBy: editor, updatedAt: this.now().toISOString() };
      this.manual.set(key, meta);
      return this.toAdmin(row, meta);
    });
  }

  async listManualPrices(filter: AdminPriceFilter, page: { skip: number; limit: number }) {
    const all = this.manualRows(filter).sort(byNewestThenKey);
    return { items: all.slice(page.skip, page.skip + page.limit).map((r) => this.toAdminRow(r)), total: all.length };
  }

  async latestManualPrices(filter: { from?: string }) {
    const latest = new Map<string, MandiPriceDto>();
    for (const row of this.manualRows({ from: filter.from }).sort(byNewestThenKey)) {
      const key = `${row.commodityId}|${row.marketId}`;
      if (!latest.has(key)) latest.set(key, row);
    }
    return [...latest.values()].map((r) => this.toAdminRow(r));
  }

  async deleteManualPrice(id: string): Promise<boolean> {
    for (const [key, meta] of this.manual) {
      if (meta.id !== id) continue;
      this.manual.delete(key);
      this.prices = this.prices.filter((p) => rowKey(p) !== key);
      return true;
    }
    return false;
  }

  async countManualPrices(filter?: { marketDate?: string }) {
    return this.manualRows({}).filter((r) => !filter?.marketDate || r.marketDate === filter.marketDate).length;
  }

  async lastManualUpdate() {
    let max: string | null = null;
    for (const m of this.manual.values()) if (!max || m.updatedAt > max) max = m.updatedAt;
    return max;
  }

  private manualRows(f: AdminPriceFilter): MandiPriceDto[] {
    return this.prices.filter(
      (p) =>
        p.source === MANUAL_SOURCE &&
        (!f.commodityId || p.commodityId === f.commodityId) &&
        (!f.districtId || p.districtId === f.districtId) &&
        (!f.marketId || p.marketId === f.marketId) &&
        (!f.from || (p.marketDate ?? '') >= f.from) &&
        (!f.to || (p.marketDate ?? '') <= f.to),
    );
  }

  private toAdminRow(row: MandiPriceDto): AdminPriceDto {
    // Every manual row has its meta: both are written together in upsertManualPrices.
    return this.toAdmin(row, this.manual.get(rowKey(row)) as ManualMeta);
  }

  private toAdmin(row: MandiPriceDto, meta: ManualMeta): AdminPriceDto {
    return {
      id: meta.id, commodityId: row.commodityId, marketId: row.marketId, districtId: row.districtId, marketDate: row.marketDate as string,
      min: row.min, modal: row.modal, max: row.max, unit: row.unit, currency: 'PKR', source: MANUAL_SOURCE, sample: false, updatedBy: meta.updatedBy, updatedAt: meta.updatedAt,
    };
  }

  private filter(q: PriceQuery): MandiPriceDto[] {
    const commodities = q.commodityIds ? new Set(q.commodityIds) : null;
    const markets = q.marketIds ? new Set(q.marketIds) : null;
    return this.prices.filter((p) => {
      if (q.commodityId && p.commodityId !== q.commodityId) return false;
      if (q.districtId && p.districtId !== q.districtId) return false;
      if (q.marketId && p.marketId !== q.marketId) return false;
      if (commodities && !commodities.has(p.commodityId)) return false;
      if (markets && !markets.has(p.marketId)) return false;
      if (q.from && (!p.marketDate || p.marketDate < q.from)) return false;
      if (q.to && (!p.marketDate || p.marketDate > q.to)) return false;
      return true;
    });
  }
}

function byNewestThenKey(a: MandiPriceDto, b: MandiPriceDto): number {
  const da = a.marketDate ?? '';
  const db = b.marketDate ?? '';
  if (da !== db) return da < db ? 1 : -1; // newest first; rows without a date last
  return a.commodityId.localeCompare(b.commodityId) || a.marketId.localeCompare(b.marketId);
}
