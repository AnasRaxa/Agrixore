import mongoose, { Schema } from 'mongoose';
import { AD_CATEGORIES, AD_KINDS, ALL_AD_PRICE_UNITS, REPORT_REASONS } from '@agrixore/shared';
import type { AdFilter, AdPatch, AdRecord, FarmerPatch, FarmerRecord, MarketRepo } from './repo';

type FarmerDoc = Omit<FarmerRecord, 'id'> & { _id: mongoose.Types.ObjectId };
type AdDoc = Omit<AdRecord, 'id' | 'sellerId'> & { _id: mongoose.Types.ObjectId; sellerId: mongoose.Types.ObjectId };
interface PhotoDoc { _id: string; ownerId: string; data: Buffer; createdAt: Date }

const farmerSchema = new Schema<FarmerDoc>(
  {
    phone: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    districtId: { type: String, required: true },
    passwordHash: { type: String, required: true },
    blocked: { type: Boolean, default: false },
    sessionVersion: { type: Number, default: 0 },
    createdAt: { type: Date, required: true },
    lastLoginAt: { type: Date, default: null },
  },
  { versionKey: false },
);
farmerSchema.index({ createdAt: -1 });

const adSchema = new Schema<AdDoc>(
  {
    sellerId: { type: Schema.Types.ObjectId, required: true, index: true },
    category: { type: String, enum: AD_CATEGORIES, required: true },
    kind: { type: String, enum: AD_KINDS, required: true },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    price: { type: Number, required: true },
    priceUnit: { type: String, enum: ALL_AD_PRICE_UNITS, required: true },
    negotiable: { type: Boolean, default: false },
    districtId: { type: String, required: true },
    place: { type: String },
    whatsapp: { type: Boolean, default: false },
    photoIds: { type: [String], default: [] },
    status: { type: String, enum: ['pending', 'live', 'rejected', 'closed'], required: true },
    rejectReason: { type: String },
    reports: {
      type: [{ _id: false, farmerId: { type: String, required: true }, reason: { type: String, enum: REPORT_REASONS, required: true }, note: { type: String }, at: { type: Date, required: true } }],
      default: [],
    },
    hidden: { type: Boolean, default: false },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
    postedAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null },
  },
  { versionKey: false },
);
adSchema.index({ status: 1, hidden: 1, expiresAt: -1 });
adSchema.index({ updatedAt: -1 });

// Photos live in MongoDB (each well under the 16 MB document limit). The id is random, so nobody can guess one.
const photoSchema = new Schema<PhotoDoc>({ _id: { type: String, required: true }, ownerId: { type: String, required: true, index: true }, data: { type: Buffer, required: true }, createdAt: { type: Date, required: true } }, { versionKey: false });

export const FarmerModel = mongoose.models.Farmer ?? mongoose.model<FarmerDoc>('Farmer', farmerSchema);
export const AdModel = mongoose.models.Ad ?? mongoose.model<AdDoc>('Ad', adSchema);
export const AdPhotoModel = mongoose.models.AdPhoto ?? mongoose.model<PhotoDoc>('AdPhoto', photoSchema, 'adphotos');

const isObjectId = (id: string) => /^[a-f0-9]{24}$/i.test(id);

const toFarmer = (d: FarmerDoc): FarmerRecord => ({
  id: d._id.toString(), phone: d.phone, name: d.name, districtId: d.districtId, passwordHash: d.passwordHash, blocked: d.blocked,
  sessionVersion: d.sessionVersion, createdAt: d.createdAt, lastLoginAt: d.lastLoginAt ?? null,
});

const toAd = (d: AdDoc): AdRecord => ({
  id: d._id.toString(), sellerId: d.sellerId.toString(), category: d.category, kind: d.kind, title: d.title, description: d.description ?? '',
  price: d.price, priceUnit: d.priceUnit, negotiable: d.negotiable, districtId: d.districtId, ...(d.place ? { place: d.place } : {}), whatsapp: d.whatsapp,
  photoIds: [...d.photoIds], status: d.status, ...(d.rejectReason ? { rejectReason: d.rejectReason } : {}),
  reports: d.reports.map((r) => ({ farmerId: r.farmerId, reason: r.reason, ...(r.note ? { note: r.note } : {}), at: r.at })),
  hidden: d.hidden, createdAt: d.createdAt, updatedAt: d.updatedAt, postedAt: d.postedAt ?? null, expiresAt: d.expiresAt ?? null,
});

export class MongoMarketRepo implements MarketRepo {
  async createFarmer(f: Omit<FarmerRecord, 'id'>): Promise<FarmerRecord | null> {
    try {
      const doc = await FarmerModel.create(f);
      return toFarmer(doc.toObject() as FarmerDoc);
    } catch (e) {
      if ((e as { code?: number }).code === 11000) return null;
      throw e;
    }
  }
  async farmerByPhone(phone: string) {
    const d = await FarmerModel.findOne({ phone }).lean<FarmerDoc | null>();
    return d ? toFarmer(d) : null;
  }
  async farmerById(id: string) {
    if (!isObjectId(id)) return null;
    const d = await FarmerModel.findById(id).lean<FarmerDoc | null>();
    return d ? toFarmer(d) : null;
  }
  async farmersByIds(ids: string[]) {
    const docs = await FarmerModel.find({ _id: { $in: ids.filter(isObjectId) } }).lean<FarmerDoc[]>();
    return docs.map(toFarmer);
  }
  async listFarmers() {
    return (await FarmerModel.find().sort({ createdAt: -1, _id: -1 }).lean<FarmerDoc[]>()).map(toFarmer);
  }
  async updateFarmer(id: string, patch: FarmerPatch) {
    if (!isObjectId(id)) return null;
    const d = await FarmerModel.findByIdAndUpdate(id, { $set: patch }, { returnDocument: 'after' }).lean<FarmerDoc | null>();
    return d ? toFarmer(d) : null;
  }
  async deleteFarmer(id: string) {
    if (!isObjectId(id)) return false;
    return (await FarmerModel.deleteOne({ _id: id })).deletedCount === 1;
  }

  async createAd(a: Omit<AdRecord, 'id'>): Promise<AdRecord> {
    const { place, rejectReason, ...rest } = a;
    const doc = await AdModel.create({ ...rest, ...(place ? { place } : {}), ...(rejectReason ? { rejectReason } : {}) });
    return toAd(doc.toObject() as AdDoc);
  }
  async adById(id: string) {
    if (!isObjectId(id)) return null;
    const d = await AdModel.findById(id).lean<AdDoc | null>();
    return d ? toAd(d) : null;
  }
  async updateAd(id: string, patch: AdPatch) {
    if (!isObjectId(id)) return null;
    const set: Record<string, unknown> = {};
    const unset: Record<string, 1> = {};
    for (const [k, v] of Object.entries(patch)) {
      if (v === null && (k === 'place' || k === 'rejectReason')) unset[k] = 1;
      else if (v !== undefined) set[k] = v;
    }
    const d = await AdModel.findByIdAndUpdate(id, { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) }, { returnDocument: 'after' }).lean<AdDoc | null>();
    return d ? toAd(d) : null;
  }
  async deleteAd(id: string) {
    if (!isObjectId(id)) return false;
    return (await AdModel.deleteOne({ _id: id })).deletedCount === 1;
  }
  async listAds(filter: AdFilter, limit?: number) {
    const q: Record<string, unknown> = {};
    if (filter.sellerId) {
      if (!isObjectId(filter.sellerId)) return [];
      q.sellerId = new mongoose.Types.ObjectId(filter.sellerId);
    }
    if (filter.status) q.status = filter.status;
    if (filter.reported) q['reports.0'] = { $exists: true };
    if (filter.visibleAt) Object.assign(q, { status: 'live', hidden: false, expiresAt: { $gt: filter.visibleAt } });
    let cursor = AdModel.find(q).sort(filter.visibleAt ? { expiresAt: -1, _id: -1 } : { updatedAt: -1, _id: -1 });
    if (limit) cursor = cursor.limit(limit);
    return (await cursor.lean<AdDoc[]>()).map(toAd);
  }
  async countOpenAds(sellerId: string) {
    if (!isObjectId(sellerId)) return 0;
    return AdModel.countDocuments({ sellerId: new mongoose.Types.ObjectId(sellerId), status: { $in: ['pending', 'live'] } });
  }

  async savePhoto(id: string, ownerId: string, data: Buffer, at: Date) {
    await AdPhotoModel.create({ _id: id, ownerId, data, createdAt: at });
  }
  async photo(id: string) {
    const d = await AdPhotoModel.findById(id).lean<PhotoDoc | null>();
    if (!d) return null;
    // lean() may hand back a BSON Binary instead of a Buffer.
    const raw: unknown = d.data;
    if (Buffer.isBuffer(raw)) return raw;
    if (raw && typeof raw === 'object' && 'buffer' in raw) return Buffer.from((raw as { buffer: Uint8Array }).buffer);
    return null;
  }
  async deletePhotos(ids: string[]) {
    if (ids.length) await AdPhotoModel.deleteMany({ _id: { $in: ids } });
  }
}
