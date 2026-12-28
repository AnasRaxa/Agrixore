import type { CommodityDto, MandiPriceDto, MarketDto } from '@agrixore/shared';

export interface MandiData {
  commodities: CommodityDto[];
  markets: MarketDto[];
  prices: MandiPriceDto[];
}

/** A store with no crops, mandis or prices. The default crops and the bundled AMIS prices are added at start-up. */
export const emptyData: MandiData = { commodities: [], markets: [], prices: [] };
