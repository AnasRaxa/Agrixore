import type { CommentRecord, CommunityRepo, PostFilter, PostPatch, PostRecord } from './repo';

const copy = (p: PostRecord): PostRecord => ({ ...p, photoIds: [...p.photoIds], likes: [...p.likes], reports: p.reports.map((r) => ({ ...r })) });
const newestFirst = (a: { createdAt: Date; id: string }, b: { createdAt: Date; id: string }) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id);

/** Used without a database (local development, tests). Same behaviour as the Mongo repo. */
export class InMemoryCommunityRepo implements CommunityRepo {
  private posts: PostRecord[] = [];
  private comments: CommentRecord[] = [];
  private seq = 0;
  private nextId = () => (++this.seq).toString(16).padStart(24, '0');

  async createPost(p: Omit<PostRecord, 'id'>) {
    const rec = copy({ ...p, id: this.nextId() });
    this.posts.push(rec);
    return copy(rec);
  }
  async postById(id: string) {
    const p = this.posts.find((x) => x.id === id);
    return p ? copy(p) : null;
  }
  async listPosts(f: PostFilter, limit: number) {
    return this.posts
      .filter((p) => (!f.visible || !p.hidden) && (!f.authorId || p.authorId === f.authorId) && (!f.reported || p.reports.length > 0) && (f.hidden === undefined || p.hidden === f.hidden))
      .sort(newestFirst)
      .slice(0, limit)
      .map(copy);
  }
  async updatePost(id: string, patch: PostPatch) {
    const p = this.posts.find((x) => x.id === id);
    if (!p) return null;
    Object.assign(p, copy({ ...p, ...patch }));
    return copy(p);
  }
  async setLike(id: string, farmerId: string, liked: boolean) {
    const p = this.posts.find((x) => x.id === id);
    if (!p) return null;
    p.likes = p.likes.filter((x) => x !== farmerId);
    if (liked) p.likes.push(farmerId);
    return copy(p);
  }
  async deletePost(id: string) {
    const before = this.posts.length;
    this.posts = this.posts.filter((p) => p.id !== id);
    this.comments = this.comments.filter((c) => c.postId !== id);
    return this.posts.length < before;
  }
  async countPostsSince(authorId: string, since: Date) {
    return this.posts.filter((p) => p.authorId === authorId && p.createdAt >= since).length;
  }

  async addComment(c: Omit<CommentRecord, 'id'>) {
    const rec = { ...c, id: this.nextId() };
    this.comments.push(rec);
    return { ...rec };
  }
  async commentById(id: string) {
    const c = this.comments.find((x) => x.id === id);
    return c ? { ...c } : null;
  }
  async listComments(postId: string, limit: number) {
    return this.comments
      .filter((c) => c.postId === postId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))
      .slice(0, limit)
      .map((c) => ({ ...c }));
  }
  async countComments(postIds: string[]) {
    const counts = new Map<string, number>();
    for (const c of this.comments) if (postIds.includes(c.postId)) counts.set(c.postId, (counts.get(c.postId) ?? 0) + 1);
    return counts;
  }
  async deleteComment(id: string) {
    const before = this.comments.length;
    this.comments = this.comments.filter((c) => c.id !== id);
    return this.comments.length < before;
  }
  async deleteCommentsBy(authorId: string) {
    this.comments = this.comments.filter((c) => c.authorId !== authorId);
  }
}
