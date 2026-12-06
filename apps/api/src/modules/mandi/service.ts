import { preferRealPrices, type CommodityDto, type MandiPriceDto, type MarketDto } from '@agrixore/shared';
import type { MandiRepo } from './repo';

export interface PricesInput {
  commodity?: string;
  district?: string;
  market?: string;
  from?: string;
  to?: string;
  page: number;
  pageSize: number;
}

export class MandiService {
  constructor(private readonly repo: MandiRepo) {}

  listCommodities(): Promise<CommodityDto[]> {
    return this.repo.listCommodities();
  }

  listMarkets(district?: string): Promise<MarketDto[]> {
    return this.repo.listMarkets(district);
  }

  /** Only crops and mandis the admin has not hidden. */
  private async visible(): Promise<{ commodityIds: string[]; marketIds: string[] }> {
    const [commodities, markets] = await Promise.all([this.repo.listCommodities(), this.repo.listMarkets()]);
    return { commodityIds: commodities.map((c) => c.id), marketIds: markets.map((m) => m.id) };
  }

  async prices(input: PricesInput): Promise<{ rows: MandiPriceDto[]; total: number }> {
    return this.repo.findPrices(
      { commodityId: input.commodity, districtId: input.district, marketId: input.market, from: input.from, to: input.to, ...(await this.visible()) },
      { skip: (input.page - 1) * input.pageSize, limit: input.pageSize },
    );
  }

  /** Newest price per commodity and market. Sample rows are hidden where a real price exists for the same commodity and district. */
  async latest(input: { commodity?: string; district?: string; market?: string }): Promise<MandiPriceDto[]> {
    const rows = await this.repo.latestPrices({ commodityId: input.commodity, districtId: input.district, marketId: input.market, ...(await this.visible()) });
    return preferRealPrices(rows);
  }
}
