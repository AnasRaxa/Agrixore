import type { CommentDto, PostDetailDto, PostDto } from '@agrixore/shared';
import { db } from './db';

const detailKey = (id: string) => `post:${id}`;

/** Kisan Community posts as last downloaded, for offline reading. */
export const communityCacheRepo = {
  async feed(): Promise<{ posts: PostDto[]; fetchedAt: number } | undefined> {
    const r = await db.communityCache.get('feed');
    return r?.posts ? { posts: r.posts, fetchedAt: r.fetchedAt } : undefined;
  },
  /** Saves the newest posts, and forgets opened posts that are no longer in the feed (so the cache stays small). */
  async putFeed(posts: PostDto[]) {
    await db.transaction('rw', db.communityCache, async () => {
      await db.communityCache.put({ key: 'feed', posts, fetchedAt: Date.now() });
      const keep = new Set(posts.map((p) => detailKey(p.id)));
      await db.communityCache.where('key').startsWith('post:').and((r) => !keep.has(r.key)).delete();
    });
  },
  /** A post the farmer just shared shows at once, before the next download. */
  async addToFeed(post: PostDto) {
    await db.transaction('rw', db.communityCache, async () => {
      const r = await db.communityCache.get('feed');
      await db.communityCache.put({ key: 'feed', posts: [post, ...(r?.posts ?? []).filter((p) => p.id !== post.id)], fetchedAt: r?.fetchedAt ?? Date.now() });
    });
  },
  async detail(id: string): Promise<{ detail: PostDetailDto; fetchedAt: number } | undefined> {
    const r = await db.communityCache.get(detailKey(id));
    return r?.detail ? { detail: r.detail, fetchedAt: r.fetchedAt } : undefined;
  },
  /** Saves one opened post and keeps its counts in the feed in step. */
  async putDetail(d: PostDetailDto) {
    await db.transaction('rw', db.communityCache, async () => {
      await db.communityCache.put({ key: detailKey(d.id), detail: d, fetchedAt: Date.now() });
      await patchFeed(d.id, (p) => ({ ...p, likes: d.likes, comments: d.commentList.length }));
    });
  },
  async setLiked(id: string, likes: number, likedByMe: boolean) {
    await db.transaction('rw', db.communityCache, async () => {
      const r = await db.communityCache.get(detailKey(id));
      if (r?.detail) await db.communityCache.put({ ...r, detail: { ...r.detail, likes, likedByMe } });
      await patchFeed(id, (p) => ({ ...p, likes }));
    });
  },
  async setComments(id: string, change: (list: CommentDto[]) => CommentDto[]) {
    await db.transaction('rw', db.communityCache, async () => {
      const r = await db.communityCache.get(detailKey(id));
      if (!r?.detail) return;
      const commentList = change(r.detail.commentList);
      await db.communityCache.put({ ...r, detail: { ...r.detail, commentList, comments: commentList.length } });
      await patchFeed(id, (p) => ({ ...p, comments: commentList.length }));
    });
  },
  async remove(id: string) {
    await db.transaction('rw', db.communityCache, async () => {
      await db.communityCache.delete(detailKey(id));
      const r = await db.communityCache.get('feed');
      if (r?.posts) await db.communityCache.put({ ...r, posts: r.posts.filter((p) => p.id !== id) });
    });
  },
};

async function patchFeed(id: string, change: (p: PostDto) => PostDto) {
  const r = await db.communityCache.get('feed');
  if (r?.posts?.some((p) => p.id === id)) await db.communityCache.put({ ...r, posts: r.posts.map((p) => (p.id === id ? change(p) : p)) });
}
