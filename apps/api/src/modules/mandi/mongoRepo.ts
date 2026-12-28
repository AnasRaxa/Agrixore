import mongoose, { Schema, type QueryFilter } from 'mongoose';
import { MANUAL_SOURCE } from '@agrixore/shared';
import type { AdminCommodityDto, AdminMarketDto, AdminPriceDto, CommodityDto, Lang2, MandiPriceDto, MarketDto } from '@agrixore/shared';
import { mongoIsReady } from '../../db/connect';
import type { AdminPriceFilter, CommodityRecord, DeleteResult, MandiAdminRepo, MandiCatalogRepo, ManualPriceRow, MarketRecord } from '../admin/priceRepo';
import type { MandiImportRepo, MandiRepo, PriceQuery } from './repo';

/** `active` is missing on documents written before crops and mandis could be hidden: missing means shown. */
interface CommodityDoc { _id: string; name: Lang2; unit: string; active?: boolean }
interface MarketDoc { _id: string; name: Lang2; districtId: string; active?: boolean }
interface PriceDoc extends Omit<MandiPriceDto, never> { ingestedAt: Date; /** set for manual prices */ updatedBy?: string; updatedAt?: Date }

const name = { en: { type: String, required: true }, ur: { type: String, required: true } };

const commoditySchema = new Schema<CommodityDoc>(
  { _id: { type: String, required: true }, name, unit: { type: String, required: true }, active: { type: Boolean, default: true } },
  { versionKey: false },
);
const marketSchema = new Schema<MarketDoc>(
  { _id: { type: String, required: true }, name, districtId: { type: String, required: true, index: true }, active: { type: Boolean, default: true } },
  { versionKey: false },
);
const priceSchema = new Schema<PriceDoc>(
  {
    commodityId: { type: String, required: true },
    marketId: { type: String, required: true },
    districtId: { type: String, required: true },
    marketDate: { type: String, default: null },
    min: { type: Number, required: true },
    modal: { type: Number, required: true },
    max: { type: Number, required: true },
    unit: { type: String, required: true },
    currency: { type: String, enum: ['PKR'], default: 'PKR' },
    source: { type: String, required: true },
    sample: { type: Boolean, default: false },
    ingestedAt: { type: Date, default: Date.now },
    updatedBy: { type: String },
    updatedAt: { type: Date },
  },
  { versionKey: false },
);
// One row per commodity + market + day, so re-importing the same day updates instead of duplicating.
priceSchema.index({ commodityId: 1, marketId: 1, marketDate: -1 }, { unique: true });
priceSchema.index({ districtId: 1, marketDate: -1 });
priceSchema.index({ marketId: 1 });

export const CommodityModel = mongoose.models.Commodity ?? mongoose.model<CommodityDoc>('Commodity', commoditySchema);
export const MarketModel = mongoose.models.Market ?? mongoose.model<MarketDoc>('Market', marketSchema);
export const PriceModel = mongoose.models.MandiPrice ?? mongoose.model<PriceDoc>('MandiPrice', priceSchema);

const SHOWN = { active: { $ne: false } };

const toPriceDto = (d: PriceDoc & { _id?: unknown }): MandiPriceDto => ({
  commodityId: d.commodityId, marketId: d.marketId, districtId: d.districtId, marketDate: d.marketDate ?? null,
  min: d.min, modal: d.modal, max: d.max, unit: d.unit, currency: 'PKR', source: d.source, sample: d.sample,
});

function priceFilter(q: PriceQuery): QueryFilter<PriceDoc> {
  const filter: QueryFilter<PriceDoc> = {};
  // A single id and an allowlist can both apply: the id must also be in the list.
  const ids = (one: string | undefined, list: string[] | undefined) => (one ? (!list || list.includes(one) ? one : { $in: [] }) : list ? { $in: list } : undefined);
  const commodity = ids(q.commodityId, q.commodityIds);
  const market = ids(q.marketId, q.marketIds);
  if (commodity !== undefined) filter.commodityId = commodity;
  if (market !== undefined) filter.marketId = market;
  if (q.districtId) filter.districtId = q.districtId;
  if (q.from || q.to) filter.marketDate = { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) };
  return filter;
}

/** How many prices use each value of `field` (commodityId or marketId). */
async function countBy(field: 'commodityId' | 'marketId', ids?: string[]): Promise<Map<string, number>> {
  const rows = await PriceModel.aggregate<{ _id: string; n: number }>([
    ...(ids ? [{ $match: { [field]: { $in: ids } } }] : []),
    { $group: { _id: `$${field}`, n: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [r._id, r.n]));
}

const commodityDto = (d: CommodityDoc, counts: Map<string, number>): AdminCommodityDto => ({
  id: d._id, name: d.name, unit: d.unit, active: d.active !== false, priceCount: counts.get(d._id) ?? 0,
});
const marketDto = (d: MarketDoc, counts: Map<string, number>): AdminMarketDto => ({
  id: d._id, name: d.name, districtId: d.districtId, active: d.active !== false, priceCount: counts.get(d._id) ?? 0,
});
const isDuplicateKey = (e: unknown) => typeof e === 'object' && e !== null && (e as { code?: unknown }).code === 11000;

/** MongoDB-backed repo. Same behaviour as InMemoryMandiRepo; the contract tests run against both when TEST_MONGODB_URI is set. */
export class MongoMandiRepo implements MandiRepo, MandiAdminRepo, MandiCatalogRepo, MandiImportRepo {
  async listCommodities(): Promise<CommodityDto[]> {
    const docs = await CommodityModel.find(SHOWN).sort({ _id: 1 }).lean<CommodityDoc[]>();
    return docs.map((d) => ({ id: d._id, name: d.name, unit: d.unit }));
  }

  async listMarkets(districtId?: string): Promise<MarketDto[]> {
    const docs = await MarketModel.find({ ...SHOWN, ...(districtId ? { districtId } : {}) }).sort({ _id: 1 }).lean<MarketDoc[]>();
    return docs.map((d) => ({ id: d._id, name: d.name, districtId: d.districtId }));
  }

  async findPrices(query: PriceQuery, page: { skip: number; limit: number }) {
    const filter = priceFilter(query);
    const [docs, total] = await Promise.all([
      PriceModel.find(filter).sort({ marketDate: -1, commodityId: 1, marketId: 1 }).skip(page.skip).limit(page.limit).lean<PriceDoc[]>(),
      PriceModel.countDocuments(filter),
    ]);
    return { rows: docs.map(toPriceDto), total };
  }

  async latestPrices(query: PriceQuery) {
    const docs = await PriceModel.aggregate<PriceDoc>([
      { $match: priceFilter(query) },
      { $sort: { marketDate: -1 } },
      { $group: { _id: { c: '$commodityId', m: '$marketId' }, doc: { $first: '$$ROOT' } } },
      { $replaceRoot: { newRoot: '$doc' } },
      { $sort: { commodityId: 1, marketId: 1 } },
    ]);
    return docs.map(toPriceDto);
  }

  async ping() {
    return mongoIsReady();
  }

  // ---- catalog: crops and mandis

  async listAllCommodities(): Promise<AdminCommodityDto[]> {
    const [docs, counts] = await Promise.all([CommodityModel.find().lean<CommodityDoc[]>(), countBy('commodityId')]);
    return docs.map((d) => commodityDto(d, counts)).sort((a, b) => a.name.en.localeCompare(b.name.en) || a.id.localeCompare(b.id));
  }

  async createCommodity(c: CommodityRecord) {
    try {
      await CommodityModel.create({ _id: c.id, name: c.name, unit: c.unit, active: c.active });
    } catch (e) {
      if (isDuplicateKey(e)) return null;
      throw e;
    }
    return commodityDto({ _id: c.id, name: c.name, unit: c.unit, active: c.active }, new Map());
  }

  async updateCommodity(id: string, c: Omit<CommodityRecord, 'id'>) {
    const doc = await CommodityModel.findByIdAndUpdate(id, { $set: { name: c.name, unit: c.unit, active: c.active } }, { returnDocument: 'after' }).lean<CommodityDoc | null>();
    return doc ? commodityDto(doc, await countBy('commodityId', [id])) : null;
  }

  async deleteCommodity(id: string): Promise<DeleteResult> {
    if (!(await CommodityModel.exists({ _id: id }))) return 'not_found';
    if (await PriceModel.exists({ commodityId: id })) return 'in_use';
    await CommodityModel.deleteOne({ _id: id });
    return 'deleted';
  }

  async listAllMarkets(): Promise<AdminMarketDto[]> {
    const [docs, counts] = await Promise.all([MarketModel.find().lean<MarketDoc[]>(), countBy('marketId')]);
    return docs.map((d) => marketDto(d, counts)).sort((a, b) => a.districtId.localeCompare(b.districtId) || a.name.en.localeCompare(b.name.en) || a.id.localeCompare(b.id));
  }

  async createMarket(m: MarketRecord) {
    try {
      await MarketModel.create({ _id: m.id, name: m.name, districtId: m.districtId, active: m.active });
    } catch (e) {
      if (isDuplicateKey(e)) return null;
      throw e;
    }
    return marketDto({ _id: m.id, name: m.name, districtId: m.districtId, active: m.active }, new Map());
  }

  async updateMarket(id: string, m: Omit<MarketRecord, 'id'>) {
    const current = await MarketModel.findById(id).lean<MarketDoc | null>();
    if (!current) return null;
    if (current.districtId !== m.districtId && (await PriceModel.exists({ marketId: id }))) return 'in_use' as const;
    const doc = await MarketModel.findByIdAndUpdate(id, { $set: { name: m.name, districtId: m.districtId, active: m.active } }, { returnDocument: 'after' }).lean<MarketDoc | null>();
    return doc ? marketDto(doc, await countBy('marketId', [id])) : null;
  }

  async deleteMarket(id: string): Promise<DeleteResult> {
    if (!(await MarketModel.exists({ _id: id }))) return 'not_found';
    if (await PriceModel.exists({ marketId: id })) return 'in_use';
    await MarketModel.deleteOne({ _id: id });
    return 'deleted';
  }

  // ---- imported prices (from a published source)

  countBySource(source: string): Promise<number> {
    return PriceModel.countDocuments({ source });
  }

  async insertMissingPrices(rows: MandiPriceDto[]): Promise<number> {
    if (rows.length === 0) return 0;
    const at = new Date();
    // $setOnInsert only: a row that already exists (for example one an admin saved) is left exactly as it is.
    const res = await PriceModel.bulkWrite(
      rows.map((r) => ({
        updateOne: {
          filter: { commodityId: r.commodityId, marketId: r.marketId, marketDate: r.marketDate },
          update: { $setOnInsert: { ...r, currency: 'PKR', ingestedAt: at } },
          upsert: true,
        },
      })),
    );
    return res.upsertedCount;
  }

  // ---- write side: manual prices entered by an admin

  async upsertManualPrices(rows: ManualPriceRow[], editor: string): Promise<AdminPriceDto[]> {
    const at = new Date();
    await PriceModel.bulkWrite(
      rows.map((r) => ({
        updateOne: {
          filter: { commodityId: r.commodityId, marketId: r.marketId, marketDate: r.marketDate },
          update: {
            $set: {
              districtId: r.districtId, min: r.min, modal: r.modal, max: r.max, unit: r.unit, currency: 'PKR', source: MANUAL_SOURCE, sample: false, updatedBy: editor, updatedAt: at,
            },
            $setOnInsert: { ingestedAt: at },
          },
          upsert: true,
        },
      })),
    );
    const docs = await PriceModel.find({
      $or: rows.map((r) => ({ commodityId: r.commodityId, marketId: r.marketId, marketDate: r.marketDate })),
    }).lean<ManualDoc[]>();
    return docs.map(toAdminDto).sort(byNewestFirst);
  }

  async listManualPrices(filter: AdminPriceFilter, page: { skip: number; limit: number }) {
    const q = manualFilter(filter);
    const [docs, total] = await Promise.all([
      PriceModel.find(q).sort({ marketDate: -1, commodityId: 1, marketId: 1 }).skip(page.skip).limit(page.limit).lean<ManualDoc[]>(),
      PriceModel.countDocuments(q),
    ]);
    return { items: docs.map(toAdminDto), total };
  }

  async latestManualPrices(filter: { from?: string }) {
    // Plain queries only: newest first, then keep the first row for each commodity and market.
    // The `from` window keeps the amount of data small.
    const docs = await PriceModel.find(manualFilter({ from: filter.from })).sort({ marketDate: -1, updatedAt: -1 }).lean<ManualDoc[]>();
    const newest = new Map<string, ManualDoc>();
    for (const d of docs) {
      const key = `${d.commodityId}|${d.marketId}`;
      if (!newest.has(key)) newest.set(key, d);
    }
    return [...newest.values()].map(toAdminDto);
  }

  async deleteManualPrice(id: string) {
    if (!/^[a-f0-9]{24}$/i.test(id)) return false;
    // Only manual rows can be deleted from the dashboard.
    const res = await PriceModel.deleteOne({ _id: id, source: MANUAL_SOURCE });
    return res.deletedCount === 1;
  }

  countManualPrices(filter?: { marketDate?: string }) {
    return PriceModel.countDocuments({ source: MANUAL_SOURCE, ...(filter?.marketDate ? { marketDate: filter.marketDate } : {}) });
  }

  async lastManualUpdate() {
    const doc = await PriceModel.findOne({ source: MANUAL_SOURCE }).sort({ updatedAt: -1 }).select('updatedAt').lean<{ updatedAt?: Date } | null>();
    return doc?.updatedAt ? doc.updatedAt.toISOString() : null;
  }
}

type ManualDoc = PriceDoc & { _id: { toString(): string } };

function manualFilter(f: AdminPriceFilter): QueryFilter<PriceDoc> {
  const filter: QueryFilter<PriceDoc> = { source: MANUAL_SOURCE };
  if (f.commodityId) filter.commodityId = f.commodityId;
  if (f.districtId) filter.districtId = f.districtId;
  if (f.marketId) filter.marketId = f.marketId;
  if (f.from || f.to) filter.marketDate = { ...(f.from ? { $gte: f.from } : {}), ...(f.to ? { $lte: f.to } : {}) };
  return filter;
}

const toAdminDto = (d: ManualDoc): AdminPriceDto => ({
  id: d._id.toString(),
  commodityId: d.commodityId,
  marketId: d.marketId,
  districtId: d.districtId,
  marketDate: d.marketDate as string,
  min: d.min, modal: d.modal, max: d.max, unit: d.unit, currency: 'PKR', source: MANUAL_SOURCE, sample: false,
  updatedBy: d.updatedBy ?? '',
  updatedAt: (d.updatedAt ?? d.ingestedAt).toISOString(),
});

const byNewestFirst = (a: AdminPriceDto, b: AdminPriceDto): number =>
  b.marketDate.localeCompare(a.marketDate) || a.commodityId.localeCompare(b.commodityId) || a.marketId.localeCompare(b.marketId);
