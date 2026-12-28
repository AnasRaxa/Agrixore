import type { CommodityDto, MandiPriceDto, MarketDto } from '@agrixore/shared';

export interface PriceQuery {
  commodityId?: string;
  districtId?: string;
  marketId?: string;
  /** ISO dates, inclusive */
  from?: string;
  to?: string;
  /** Only these crops (used to leave out hidden ones). */
  commodityIds?: string[];
  /** Only these mandis (used to leave out hidden ones). */
  marketIds?: string[];
}

export interface MandiRepo {
  /** Crops farmers can see (hidden ones are left out). */
  listCommodities(): Promise<CommodityDto[]>;
  /** Mandis farmers can see (hidden ones are left out). */
  listMarkets(districtId?: string): Promise<MarketDto[]>;
  /** Newest market date first. */
  findPrices(query: PriceQuery, page: { skip: number; limit: number }): Promise<{ rows: MandiPriceDto[]; total: number }>;
  /** The most recent row for each commodity + market pair. */
  latestPrices(query: Pick<PriceQuery, 'commodityId' | 'districtId' | 'marketId' | 'commodityIds' | 'marketIds'>): Promise<MandiPriceDto[]>;
  /** True when the data store can answer requests (used by the readiness probe). */
  ping(): Promise<boolean>;
}

/** Imported prices (from a published source, not typed in by an admin). */
export interface MandiImportRepo {
  /** How many stored prices carry this exact source. */
  countBySource(source: string): Promise<number>;
  /**
   * Stores each price whose commodity + market + market date is not stored yet. Existing rows (also ones an
   * admin saved) are never changed. Returns how many were added.
   */
  insertMissingPrices(rows: MandiPriceDto[]): Promise<number>;
}
