import { randomBytes } from 'node:crypto';
import {
  AD_LIMITS, AUTO_HIDE_POST_REPORTS, COMMUNITY_LIMITS,
  type AdminPostDto, type CommentDto, type PostDetailDto, type PostDto, type PostInput, type PostReportReason,
} from '@agrixore/shared';
import { AppError } from '../../lib/errors';
import { cleanJpeg } from '../../lib/jpeg';
import { notFoundError, validationFailed } from '../admin/errors';
import type { FarmerRecord, MarketRepo } from '../market/repo';
import type { CommentRecord, CommunityRepo, PostRecord } from './repo';
import type { ADMIN_POST_VIEWS } from './schema';

const DAY_MS = 86_400_000;
const postGone = () => notFoundError('That post was not found. It may have been removed.');
const notAllowed = (message: string) => new AppError(409, 'NOT_ALLOWED', message);

/** Kisan Community: posts, likes, comments and reports. Farmer accounts and photos come from the marketplace. */
export class CommunityService {
  private readonly now: () => Date;

  constructor(
    private readonly repo: CommunityRepo,
    private readonly farmers: MarketRepo,
    opts: { now?: () => Date } = {},
  ) {
    this.now = opts.now ?? (() => new Date());
  }

  // ---------------------------------------------------------------- reading

  /** The feed phones download: newest first, without hidden posts or posts of blocked farmers. */
  async feed(): Promise<PostDto[]> {
    const posts = await this.repo.listPosts({ visible: true }, COMMUNITY_LIMITS.feedSize);
    return this.toPublic(posts);
  }

  async detail(id: string, viewer: FarmerRecord | null): Promise<PostDetailDto> {
    const { post, author } = await this.visible(id);
    const comments = await this.repo.listComments(post.id, COMMUNITY_LIMITS.commentsPerPost);
    const names = await this.names(comments.map((c) => c.authorId));
    const commentList = comments.flatMap((c): CommentDto[] => {
      const a = names.get(c.authorId);
      return a && !a.blocked ? [{ id: c.id, authorId: c.authorId, authorName: a.name, text: c.text, createdAt: c.createdAt.toISOString() }] : [];
    });
    return { ...this.dto(post, author.name, commentList.length), likedByMe: !!viewer && post.likes.includes(viewer.id), commentList };
  }

  // ---------------------------------------------------------------- writing

  async create(f: FarmerRecord, input: PostInput, photos: Buffer[]): Promise<PostDto> {
    const since = new Date(this.now().getTime() - DAY_MS);
    if ((await this.repo.countPostsSince(f.id, since)) >= COMMUNITY_LIMITS.postsPerDay) {
      throw new AppError(429, 'TOO_MANY_POSTS', `You can share up to ${COMMUNITY_LIMITS.postsPerDay} posts a day. Try again tomorrow.`);
    }
    const cleaned = checkPhotos(photos);
    const photoIds: string[] = [];
    for (const data of cleaned) {
      const id = randomBytes(16).toString('hex');
      await this.farmers.savePhoto(id, f.id, data, this.now());
      photoIds.push(id);
    }
    const post = await this.repo.createPost({
      authorId: f.id, text: input.text, topic: input.topic, ...(input.cropId ? { cropId: input.cropId } : {}), districtId: input.districtId,
      photoIds, likes: [], reports: [], hidden: false, createdAt: this.now(),
    });
    return this.dto(post, f.name, 0);
  }

  async like(f: FarmerRecord, id: string, liked: boolean): Promise<{ likes: number; likedByMe: boolean }> {
    await this.visible(id);
    const saved = await this.repo.setLike(id, f.id, liked);
    if (!saved) throw postGone();
    return { likes: saved.likes.length, likedByMe: saved.likes.includes(f.id) };
  }

  async comment(f: FarmerRecord, id: string, text: string): Promise<CommentDto> {
    const { post } = await this.visible(id);
    const c = await this.repo.addComment({ postId: post.id, authorId: f.id, text, createdAt: this.now() });
    return { id: c.id, authorId: f.id, authorName: f.name, text: c.text, createdAt: c.createdAt.toISOString() };
  }

  /** The comment's writer, or the post's author, may delete a comment. */
  async deleteComment(f: FarmerRecord, postId: string, commentId: string): Promise<void> {
    const c = await this.repo.commentById(commentId);
    const post = await this.repo.postById(postId);
    if (!c || !post || c.postId !== post.id) throw notFoundError('That comment was not found.');
    if (c.authorId !== f.id && post.authorId !== f.id) throw notAllowed('You can only delete your own comments.');
    await this.repo.deleteComment(c.id);
  }

  async report(f: FarmerRecord, id: string, reason: PostReportReason): Promise<void> {
    const { post } = await this.visible(id);
    if (post.authorId === f.id) throw notAllowed('You cannot report your own post.');
    if (post.reports.some((r) => r.farmerId === f.id)) return; // one report per farmer
    const reports = [...post.reports, { farmerId: f.id, reason, at: this.now() }];
    await this.repo.updatePost(post.id, { reports, hidden: post.hidden || reports.length >= AUTO_HIDE_POST_REPORTS });
  }

  async myPosts(f: FarmerRecord): Promise<PostDto[]> {
    const posts = await this.repo.listPosts({ authorId: f.id }, COMMUNITY_LIMITS.feedSize);
    const counts = await this.repo.countComments(posts.map((p) => p.id));
    return posts.map((p) => this.dto(p, f.name, counts.get(p.id) ?? 0));
  }

  async deleteOwn(f: FarmerRecord, id: string): Promise<void> {
    const post = await this.repo.postById(id);
    if (!post || post.authorId !== f.id) throw postGone();
    await this.remove(post);
  }

  /** When a farmer deletes their account: their posts (with photos and comments) and their comments go too. */
  async removeAllOf(farmerId: string): Promise<void> {
    for (const p of await this.repo.listPosts({ authorId: farmerId }, 10_000)) await this.remove(p);
    await this.repo.deleteCommentsBy(farmerId);
  }

  // ---------------------------------------------------------------- admin

  async adminPosts(view: (typeof ADMIN_POST_VIEWS)[number]): Promise<AdminPostDto[]> {
    const filter = view === 'reported' ? { reported: true } : view === 'hidden' ? { hidden: true } : {};
    const posts = await this.repo.listPosts(filter, 500);
    const [authors, counts] = await Promise.all([this.names(posts.map((p) => p.authorId)), this.repo.countComments(posts.map((p) => p.id))]);
    return posts.map((p) => {
      const a = authors.get(p.authorId);
      return {
        ...this.dto(p, a?.name ?? '(deleted account)', counts.get(p.id) ?? 0),
        hidden: p.hidden, authorPhone: a?.phone ?? '', authorBlocked: a?.blocked ?? false,
        reports: p.reports.map((r) => ({ reason: r.reason, at: r.at.toISOString() })),
      };
    });
  }

  /** Hide a post, or show it again (its reports are cleared, so it is not hidden again at once). */
  async setHidden(id: string, hidden: boolean): Promise<void> {
    const saved = await this.repo.updatePost(id, hidden ? { hidden } : { hidden, reports: [] });
    if (!saved) throw postGone();
  }

  async adminDelete(id: string): Promise<void> {
    const post = await this.repo.postById(id);
    if (!post) throw postGone();
    await this.remove(post);
  }

  // ---------------------------------------------------------------- helpers

  private dto(p: PostRecord, authorName: string, comments: number): PostDto {
    return {
      id: p.id, authorId: p.authorId, authorName, text: p.text, topic: p.topic, ...(p.cropId ? { cropId: p.cropId } : {}), districtId: p.districtId,
      photoIds: [...p.photoIds], likes: p.likes.length, comments, createdAt: p.createdAt.toISOString(),
    };
  }

  private async toPublic(posts: PostRecord[]): Promise<PostDto[]> {
    const [authors, counts] = await Promise.all([this.names(posts.map((p) => p.authorId)), this.repo.countComments(posts.map((p) => p.id))]);
    return posts.flatMap((p) => {
      const a = authors.get(p.authorId);
      return a && !a.blocked ? [this.dto(p, a.name, counts.get(p.id) ?? 0)] : [];
    });
  }

  private async names(ids: string[]): Promise<Map<string, FarmerRecord>> {
    const unique = [...new Set(ids)];
    return new Map((await this.farmers.farmersByIds(unique)).map((f) => [f.id, f]));
  }

  private async visible(id: string): Promise<{ post: PostRecord; author: FarmerRecord }> {
    const post = await this.repo.postById(id);
    if (!post || post.hidden) throw postGone();
    const author = await this.farmers.farmerById(post.authorId);
    if (!author || author.blocked) throw postGone();
    return { post, author };
  }

  private async remove(post: PostRecord): Promise<void> {
    await this.repo.deletePost(post.id);
    await this.farmers.deletePhotos(post.photoIds);
  }
}

/** Re-encodes each photo (drops EXIF and GPS) and checks its size, like marketplace photos. */
function checkPhotos(photos: Buffer[]): Buffer[] {
  const problems: Array<{ path: string; message: string }> = [];
  const cleaned = photos.map((p, i) => {
    const jpeg = cleanJpeg(p);
    if (!jpeg) problems.push({ path: `photos.${i}`, message: 'The photo could not be read. Choose another photo.' });
    else if (jpeg.data.length > AD_LIMITS.photoBytes || Math.max(jpeg.width, jpeg.height) > AD_LIMITS.photoSide) problems.push({ path: `photos.${i}`, message: 'The photo is too large.' });
    return jpeg?.data ?? Buffer.alloc(0);
  });
  if (problems.length) throw validationFailed(problems);
  return cleaned;
}

export type { CommentRecord };
