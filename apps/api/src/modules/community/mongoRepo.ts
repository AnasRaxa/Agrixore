import mongoose, { Schema, type QueryFilter } from 'mongoose';
import { POST_REPORT_REASONS, POST_TOPICS } from '@agrixore/shared';
import type { CommentRecord, CommunityRepo, PostFilter, PostPatch, PostRecord } from './repo';

type PostDoc = Omit<PostRecord, 'id' | 'authorId'> & { _id: mongoose.Types.ObjectId; authorId: mongoose.Types.ObjectId };
type CommentDoc = Omit<CommentRecord, 'id' | 'postId' | 'authorId'> & { _id: mongoose.Types.ObjectId; postId: mongoose.Types.ObjectId; authorId: mongoose.Types.ObjectId };

const postSchema = new Schema<PostDoc>(
  {
    authorId: { type: Schema.Types.ObjectId, required: true, index: true },
    text: { type: String, required: true },
    topic: { type: String, enum: POST_TOPICS, required: true },
    cropId: { type: String },
    districtId: { type: String, required: true },
    photoIds: { type: [String], default: [] },
    likes: { type: [String], default: [] },
    reports: {
      type: [{ _id: false, farmerId: { type: String, required: true }, reason: { type: String, enum: POST_REPORT_REASONS, required: true }, at: { type: Date, required: true } }],
      default: [],
    },
    hidden: { type: Boolean, default: false },
    createdAt: { type: Date, required: true },
  },
  { versionKey: false },
);
postSchema.index({ hidden: 1, createdAt: -1 });

const commentSchema = new Schema<CommentDoc>(
  {
    postId: { type: Schema.Types.ObjectId, required: true, index: true },
    authorId: { type: Schema.Types.ObjectId, required: true, index: true },
    text: { type: String, required: true },
    createdAt: { type: Date, required: true },
  },
  { versionKey: false },
);

export const PostModel = mongoose.models.CommunityPost ?? mongoose.model<PostDoc>('CommunityPost', postSchema, 'communityposts');
export const CommentModel = mongoose.models.CommunityComment ?? mongoose.model<CommentDoc>('CommunityComment', commentSchema, 'communitycomments');

const isId = (id: string) => mongoose.isValidObjectId(id) && /^[a-f0-9]{24}$/i.test(id);

const toPost = (d: PostDoc): PostRecord => ({
  id: d._id.toString(), authorId: d.authorId.toString(), text: d.text, topic: d.topic, ...(d.cropId ? { cropId: d.cropId } : {}), districtId: d.districtId,
  photoIds: [...d.photoIds], likes: [...d.likes], reports: d.reports.map((r) => ({ farmerId: r.farmerId, reason: r.reason, at: r.at })), hidden: d.hidden, createdAt: d.createdAt,
});
const toComment = (d: CommentDoc): CommentRecord => ({ id: d._id.toString(), postId: d.postId.toString(), authorId: d.authorId.toString(), text: d.text, createdAt: d.createdAt });

/** MongoDB-backed repo. The contract tests run it against the in-memory repo when TEST_MONGODB_URI is set. */
export class MongoCommunityRepo implements CommunityRepo {
  async createPost(p: Omit<PostRecord, 'id'>) {
    const doc = await PostModel.create({ ...p, authorId: new mongoose.Types.ObjectId(p.authorId) });
    return toPost(doc.toObject() as PostDoc);
  }
  async postById(id: string) {
    if (!isId(id)) return null;
    const d = await PostModel.findById(id).lean<PostDoc | null>();
    return d ? toPost(d) : null;
  }
  async listPosts(f: PostFilter, limit: number) {
    const q: QueryFilter<PostDoc> = {};
    if (f.visible) q.hidden = { $ne: true };
    if (f.hidden !== undefined) q.hidden = f.hidden;
    if (f.authorId) {
      if (!isId(f.authorId)) return [];
      q.authorId = new mongoose.Types.ObjectId(f.authorId);
    }
    if (f.reported) q['reports.0'] = { $exists: true };
    const docs = await PostModel.find(q).sort({ createdAt: -1, _id: -1 }).limit(limit).lean<PostDoc[]>();
    return docs.map(toPost);
  }
  async updatePost(id: string, patch: PostPatch) {
    if (!isId(id)) return null;
    const d = await PostModel.findByIdAndUpdate(id, { $set: patch }, { returnDocument: 'after' }).lean<PostDoc | null>();
    return d ? toPost(d) : null;
  }
  async setLike(id: string, farmerId: string, liked: boolean) {
    if (!isId(id)) return null;
    const d = await PostModel.findByIdAndUpdate(id, liked ? { $addToSet: { likes: farmerId } } : { $pull: { likes: farmerId } }, { returnDocument: 'after' }).lean<PostDoc | null>();
    return d ? toPost(d) : null;
  }
  async deletePost(id: string) {
    if (!isId(id)) return false;
    const res = await PostModel.deleteOne({ _id: id });
    await CommentModel.deleteMany({ postId: id });
    return res.deletedCount === 1;
  }
  async countPostsSince(authorId: string, since: Date) {
    if (!isId(authorId)) return 0;
    return PostModel.countDocuments({ authorId: new mongoose.Types.ObjectId(authorId), createdAt: { $gte: since } });
  }

  async addComment(c: Omit<CommentRecord, 'id'>) {
    const doc = await CommentModel.create({ ...c, postId: new mongoose.Types.ObjectId(c.postId), authorId: new mongoose.Types.ObjectId(c.authorId) });
    return toComment(doc.toObject() as CommentDoc);
  }
  async commentById(id: string) {
    if (!isId(id)) return null;
    const d = await CommentModel.findById(id).lean<CommentDoc | null>();
    return d ? toComment(d) : null;
  }
  async listComments(postId: string, limit: number) {
    if (!isId(postId)) return [];
    const docs = await CommentModel.find({ postId: new mongoose.Types.ObjectId(postId) }).sort({ createdAt: 1, _id: 1 }).limit(limit).lean<CommentDoc[]>();
    return docs.map(toComment);
  }
  async countComments(postIds: string[]) {
    const ids = postIds.filter(isId).map((id) => new mongoose.Types.ObjectId(id));
    if (ids.length === 0) return new Map<string, number>();
    const rows = await CommentModel.aggregate<{ _id: mongoose.Types.ObjectId; n: number }>([{ $match: { postId: { $in: ids } } }, { $group: { _id: '$postId', n: { $sum: 1 } } }]);
    return new Map(rows.map((r) => [r._id.toString(), r.n]));
  }
  async deleteComment(id: string) {
    if (!isId(id)) return false;
    return (await CommentModel.deleteOne({ _id: id })).deletedCount === 1;
  }
  async deleteCommentsBy(authorId: string) {
    if (isId(authorId)) await CommentModel.deleteMany({ authorId: new mongoose.Types.ObjectId(authorId) });
  }
}
