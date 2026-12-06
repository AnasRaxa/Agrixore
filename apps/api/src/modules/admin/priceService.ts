import { addDays, todayInPakistan, type AdminPriceDto, type PriceInput, type PriceSummary } from '@agrixore/shared';
import { notFoundError, validationFailed } from './errors';
import type { AdminPriceFilter, MandiAdminRepo, MandiCatalogRepo, ManualPriceRow } from './priceRepo';

/** A mandi counts as "covered" for a crop when its newest manual price is no older than this many days. */
const FRESH_DAYS = 7;

/** What the dashboard does with prices: list, save, delete and summarise. */
export class AdminPriceService {
  constructor(
    private readonly repo: MandiAdminRepo,
    private readonly catalog: MandiCatalogRepo,
    private readonly now: () => Date = () => new Date(),
  ) {}

  list(filter: AdminPriceFilter, page: number, limit: number): Promise<{ items: AdminPriceDto[]; total: number }> {
    return this.repo.listManualPrices(filter, { skip: (page - 1) * limit, limit });
  }

  /** Checks every price against the crop and mandi lists, then stores it with the mandi's district and the crop's unit. */
  async save(prices: PriceInput[], editorEmail: string): Promise<AdminPriceDto[]> {
    const today = todayInPakistan(this.now());
    const [commodities, markets] = await Promise.all([this.catalog.listAllCommodities(), this.catalog.listAllMarkets()]);
    const commodityById = new Map(commodities.map((c) => [c.id, c]));
    const marketById = new Map(markets.map((m) => [m.id, m]));

    const problems: Array<{ path: string; message: string }> = [];
    const rows: ManualPriceRow[] = [];
    prices.forEach((p, i) => {
      const commodity = commodityById.get(p.commodityId);
      const market = marketById.get(p.marketId);
      if (!commodity) problems.push({ path: `prices.${i}.commodityId`, message: 'Unknown crop' });
      else if (!commodity.active) problems.push({ path: `prices.${i}.commodityId`, message: 'This crop is hidden. Show it again before adding prices.' });
      if (!market) problems.push({ path: `prices.${i}.marketId`, message: 'Unknown mandi' });
      else if (!market.active) problems.push({ path: `prices.${i}.marketId`, message: 'This mandi is hidden. Show it again before adding prices.' });
      if (p.marketDate > today) problems.push({ path: `prices.${i}.marketDate`, message: 'The date is in the future' });
      if (commodity && market) rows.push({ ...p, districtId: market.districtId, unit: commodity.unit });
    });
    if (problems.length) throw validationFailed(problems);
    return this.repo.upsertManualPrices(rows, editorEmail);
  }

  async remove(id: string): Promise<void> {
    if (!(await this.repo.deleteManualPrice(id))) throw notFoundError('That price was not found. It may already be deleted.');
  }

  async summary(): Promise<PriceSummary> {
    const today = todayInPakistan(this.now());
    const cutoff = addDays(today, -FRESH_DAYS);
    const [latest, totalEntries, entriesToday, lastUpdatedAt, commodities, markets] = await Promise.all([
      this.repo.latestManualPrices({}),
      this.repo.countManualPrices(),
      this.repo.countManualPrices({ marketDate: today }),
      this.repo.lastManualUpdate(),
      this.catalog.listAllCommodities(),
      this.catalog.listAllMarkets(),
    ]);
    const shownMarkets = new Set(markets.filter((m) => m.active).map((m) => m.id));
    return {
      today,
      totalEntries,
      entriesToday,
      lastUpdatedAt,
      marketCount: shownMarkets.size,
      commodities: commodities
        .filter((c) => c.active)
        .map((c) => {
          const rows = latest.filter((r) => r.commodityId === c.id);
          return {
            commodityId: c.id,
            name: c.name,
            latestMarketDate: rows.reduce<string | null>((max, r) => (!max || r.marketDate > max ? r.marketDate : max), null),
            marketsCovered: rows.filter((r) => r.marketDate >= cutoff && shownMarkets.has(r.marketId)).length,
          };
        }),
    };
  }
}
