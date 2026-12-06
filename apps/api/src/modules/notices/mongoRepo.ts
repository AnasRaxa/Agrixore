import mongoose, { Schema } from 'mongoose';
import { NOTICE_LINKS, NOTICE_TYPES, PROVINCE_IDS, type AdminNoticeDto, type NoticeDto, type NoticeInput, type NoticeStatus } from '@agrixore/shared';
import { MAX_PUBLIC_NOTICES, toPublic, type NoticeRepo } from './repo';

interface NoticeDoc extends Omit<AdminNoticeDto, 'id' | 'publishedAt' | 'createdAt' | 'updatedAt'> {
  _id: mongoose.Types.ObjectId;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const lang2 = { en: { type: String, required: true }, ur: { type: String, required: true } };
const noticeSchema = new Schema<NoticeDoc>(
  {
    status: { type: String, enum: ['draft', 'published'], required: true },
    type: { type: String, enum: NOTICE_TYPES, required: true },
    title: lang2,
    body: lang2,
    districtIds: { type: [String], default: [] },
    provinces: { type: [String], enum: PROVINCE_IDS, default: [] },
    crops: { type: [String], default: [] },
    urgent: { type: Boolean, default: false },
    sourceName: { type: String, required: true },
    sourceUrl: { type: String },
    startsOn: { type: String, required: true },
    endsOn: { type: String, required: true },
    link: { type: String, enum: NOTICE_LINKS },
    publishedAt: { type: Date, default: null },
    createdBy: { type: String, required: true },
    updatedBy: { type: String, required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { versionKey: false },
);
noticeSchema.index({ status: 1, endsOn: 1, publishedAt: -1 });
noticeSchema.index({ updatedAt: -1 });

export const NoticeModel = mongoose.models.Notice ?? mongoose.model<NoticeDoc>('Notice', noticeSchema);

const toAdmin = (d: NoticeDoc): AdminNoticeDto => ({
  id: d._id.toString(), status: d.status, type: d.type, title: { en: d.title.en, ur: d.title.ur }, body: { en: d.body.en, ur: d.body.ur },
  districtIds: [...d.districtIds], provinces: [...d.provinces], crops: [...d.crops], urgent: d.urgent, sourceName: d.sourceName,
  ...(d.sourceUrl ? { sourceUrl: d.sourceUrl } : {}), startsOn: d.startsOn, endsOn: d.endsOn, ...(d.link ? { link: d.link } : {}),
  publishedAt: d.publishedAt ? d.publishedAt.toISOString() : null, createdBy: d.createdBy, updatedBy: d.updatedBy,
  createdAt: d.createdAt.toISOString(), updatedAt: d.updatedAt.toISOString(),
});

/** Fields a save writes. Empty optional fields are removed rather than stored as "". */
function fields(i: NoticeInput) {
  const set = {
    status: i.status, type: i.type, title: i.title, body: i.body, districtIds: i.districtIds, provinces: i.provinces, crops: i.crops,
    urgent: i.urgent, sourceName: i.sourceName, startsOn: i.startsOn, endsOn: i.endsOn,
    ...(i.sourceUrl ? { sourceUrl: i.sourceUrl } : {}), ...(i.link ? { link: i.link } : {}),
  };
  const unset = { ...(i.sourceUrl ? {} : { sourceUrl: 1 }), ...(i.link ? {} : { link: 1 }) };
  return { set, unset };
}

const isObjectId = (id: string) => /^[a-f0-9]{24}$/i.test(id);

export class MongoNoticeRepo implements NoticeRepo {
  async listPublic(today: string): Promise<NoticeDto[]> {
    const docs = await NoticeModel.find({ status: 'published', endsOn: { $gte: today } }).sort({ publishedAt: -1 }).limit(MAX_PUBLIC_NOTICES).lean<NoticeDoc[]>();
    return docs.map((d) => toPublic(toAdmin(d)));
  }

  async listAll(filter: { status?: NoticeStatus }): Promise<AdminNoticeDto[]> {
    const docs = await NoticeModel.find(filter.status ? { status: filter.status } : {}).sort({ updatedAt: -1, _id: -1 }).lean<NoticeDoc[]>();
    return docs.map(toAdmin);
  }

  async create(input: NoticeInput, editor: string, now: Date): Promise<AdminNoticeDto> {
    const doc = await NoticeModel.create({
      ...fields(input).set, publishedAt: input.status === 'published' ? now : null, createdBy: editor, updatedBy: editor, createdAt: now, updatedAt: now,
    });
    return toAdmin(doc.toObject() as NoticeDoc);
  }

  async update(id: string, input: NoticeInput, editor: string, now: Date): Promise<AdminNoticeDto | null> {
    if (!isObjectId(id)) return null;
    const current = await NoticeModel.findById(id).select('publishedAt').lean<{ publishedAt: Date | null } | null>();
    if (!current) return null;
    const { set, unset } = fields(input);
    const publishedAt = current.publishedAt ?? (input.status === 'published' ? now : null);
    const doc = await NoticeModel.findByIdAndUpdate(
      id,
      { $set: { ...set, publishedAt, updatedBy: editor, updatedAt: now }, ...(Object.keys(unset).length ? { $unset: unset } : {}) },
      { returnDocument: 'after' },
    ).lean<NoticeDoc | null>();
    return doc ? toAdmin(doc) : null;
  }

  async delete(id: string): Promise<boolean> {
    if (!isObjectId(id)) return false;
    return (await NoticeModel.deleteOne({ _id: id })).deletedCount === 1;
  }
}
