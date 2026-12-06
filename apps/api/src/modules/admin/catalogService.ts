import { DEFAULT_COMMODITIES, MANDI_UNIT, marketIdFor, slugify, type AdminCommodityDto, type AdminMarketDto, type CommodityInput, type MarketInput } from '@agrixore/shared';
import { AppError } from '../../lib/errors';
import { notFoundError, validationFailed } from './errors';
import type { MandiCatalogRepo } from './priceRepo';

const conflict = (message: string) => new AppError(409, 'CONFLICT', message);
const noEnglishLetters = () => validationFailed([{ path: 'name.en', message: 'Use English letters or numbers in the English name' }]);

/** Adds, edits, hides and deletes the crops and mandis that prices are entered for. */
export class CatalogService {
  constructor(private readonly repo: MandiCatalogRepo) {}

  /** Fills an empty crop list with the default crops. Does nothing once any crop exists, so deleted defaults stay deleted. */
  async ensureDefaults(): Promise<void> {
    if ((await this.repo.listAllCommodities()).length > 0) return;
    for (const c of DEFAULT_COMMODITIES) await this.repo.createCommodity({ id: c.id, name: c.name, unit: MANDI_UNIT, active: true });
  }

  listCommodities(): Promise<AdminCommodityDto[]> {
    return this.repo.listAllCommodities();
  }

  async createCommodity(input: CommodityInput): Promise<AdminCommodityDto> {
    const id = slugify(input.name.en);
    if (!id) throw noEnglishLetters();
    const created = await this.repo.createCommodity({ id, ...input });
    if (!created) throw conflict(`A crop called "${input.name.en}" already exists. Edit that one instead.`);
    return created;
  }

  async updateCommodity(id: string, input: CommodityInput): Promise<AdminCommodityDto> {
    const updated = await this.repo.updateCommodity(id, input);
    if (!updated) throw notFoundError('That crop was not found. It may have been deleted.');
    return updated;
  }

  async deleteCommodity(id: string): Promise<void> {
    const result = await this.repo.deleteCommodity(id);
    if (result === 'not_found') throw notFoundError('That crop was not found. It may already be deleted.');
    if (result === 'in_use') throw conflict('This crop has saved prices, so it cannot be deleted. Hide it instead: farmers will stop seeing it.');
  }

  listMarkets(): Promise<AdminMarketDto[]> {
    return this.repo.listAllMarkets();
  }

  async createMarket(input: MarketInput): Promise<AdminMarketDto> {
    const id = marketIdFor(input.districtId, input.name.en);
    if (!id) throw noEnglishLetters();
    const created = await this.repo.createMarket({ id, ...input });
    if (!created) throw conflict(`A mandi called "${input.name.en}" already exists in this district. Edit that one instead.`);
    return created;
  }

  async updateMarket(id: string, input: MarketInput): Promise<AdminMarketDto> {
    const updated = await this.repo.updateMarket(id, input);
    if (updated === 'in_use') throw conflict('This mandi has saved prices, so its district cannot change. Add a new mandi for the other district instead.');
    if (!updated) throw notFoundError('That mandi was not found. It may have been deleted.');
    return updated;
  }

  async deleteMarket(id: string): Promise<void> {
    const result = await this.repo.deleteMarket(id);
    if (result === 'not_found') throw notFoundError('That mandi was not found. It may already be deleted.');
    if (result === 'in_use') throw conflict('This mandi has saved prices, so it cannot be deleted. Hide it instead: farmers will stop seeing it.');
  }
}
