import type { AdminCommodityDto, AdminMarketDto, AdminPriceDto, Lang2 } from '@agrixore/shared';

export interface AdminPriceFilter {
  commodityId?: string;
  districtId?: string;
  marketId?: string;
  /** ISO market dates, inclusive */
  from?: string;
  to?: string;
}

/** A price ready to store: the service has already checked the crop and mandi and looked up the district and unit. */
export interface ManualPriceRow {
  commodityId: string;
  marketId: string;
  districtId: string;
  unit: string;
  /** YYYY-MM-DD */
  marketDate: string;
  min: number;
  modal: number;
  max: number;
}

/**
 * Write side of the mandi data: prices typed in by an admin ("manual" source).
 * The same stores that serve farmers (InMemoryMandiRepo, MongoMandiRepo) implement this, so a saved price
 * shows up in GET /mandi/prices/latest immediately.
 */
export interface MandiAdminRepo {
  /** Creates or updates one price per commodity + market + market date. */
  upsertManualPrices(rows: ManualPriceRow[], editor: string): Promise<AdminPriceDto[]>;
  /** Newest market date first. */
  listManualPrices(filter: AdminPriceFilter, page: { skip: number; limit: number }): Promise<{ items: AdminPriceDto[]; total: number }>;
  /** The newest manual price for each commodity and market, ignoring any older than `from`. */
  latestManualPrices(filter: { from?: string }): Promise<AdminPriceDto[]>;
  deleteManualPrice(id: string): Promise<boolean>;
  countManualPrices(filter?: { marketDate?: string }): Promise<number>;
  /** ISO timestamp of the most recent manual change, or null. */
  lastManualUpdate(): Promise<string | null>;
}

export type DeleteResult = 'deleted' | 'not_found' | 'in_use';
export interface CommodityRecord { id: string; name: Lang2; unit: string; active: boolean }
export interface MarketRecord { id: string; name: Lang2; districtId: string; active: boolean }

/** The crops and mandis the admin manages. Hidden ones stay stored (with their prices) but farmers do not see them. */
export interface MandiCatalogRepo {
  /** Every crop, hidden ones too, with how many prices use it. Sorted by English name. */
  listAllCommodities(): Promise<AdminCommodityDto[]>;
  /** null when the id is already taken. */
  createCommodity(c: CommodityRecord): Promise<AdminCommodityDto | null>;
  /** null when there is no such crop. */
  updateCommodity(id: string, c: Omit<CommodityRecord, 'id'>): Promise<AdminCommodityDto | null>;
  /** A crop that any price uses is 'in_use' and stays. */
  deleteCommodity(id: string): Promise<DeleteResult>;

  /** Every mandi, hidden ones too, with how many prices use it. Sorted by district, then English name. */
  listAllMarkets(): Promise<AdminMarketDto[]>;
  createMarket(m: MarketRecord): Promise<AdminMarketDto | null>;
  /** 'in_use' when the district would change while prices still point at the old one. */
  updateMarket(id: string, m: Omit<MarketRecord, 'id'>): Promise<AdminMarketDto | null | 'in_use'>;
  deleteMarket(id: string): Promise<DeleteResult>;
}
