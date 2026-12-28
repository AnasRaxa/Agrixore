import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { InMemoryCommunityRepo } from './inMemoryRepo';
import { CommentModel, MongoCommunityRepo, PostModel } from './mongoRepo';
import type { CommunityRepo, PostRecord } from './repo';

const t = (iso: string) => new Date(iso);
const A = 'a'.repeat(24);
const B = 'b'.repeat(24);
/** Test text only. Not a real post. */
const post = (over: Partial<PostRecord> = {}): Omit<PostRecord, 'id'> => ({
  authorId: A, text: 'Test post', topic: 'field', districtId: 'vehari', photoIds: ['c'.repeat(32)], likes: [], reports: [], hidden: false,
  createdAt: t('2026-10-01T05:00:00Z'), ...over,
});

function contract(label: string, make: () => Promise<{ repo: () => CommunityRepo; reset: () => Promise<void>; close?: () => Promise<void> }>, skip = false) {
  describe.skipIf(skip)(`community repo contract: ${label}`, () => {
    let h: Awaited<ReturnType<typeof make>>;
    beforeAll(async () => {
      h = await make();
    });
    beforeEach(async () => h.reset());
    afterAll(() => h.close?.());

    it('stores posts and lists them newest first with filters', async () => {
      const p1 = await h.repo().createPost(post({ cropId: 'wheat' }));
      expect(p1).toMatchObject({ authorId: A, cropId: 'wheat', topic: 'field', hidden: false, photoIds: ['c'.repeat(32)] });
      expect(p1.id).toMatch(/^[a-f0-9]{24}$/);
      const p2 = await h.repo().createPost(post({ authorId: B, createdAt: t('2026-10-02T05:00:00Z'), hidden: true }));
      const p3 = await h.repo().createPost(post({ createdAt: t('2026-10-03T05:00:00Z'), reports: [{ farmerId: B, reason: 'spam', at: t('2026-10-03T06:00:00Z') }] }));
      expect((await h.repo().postById(p1.id))?.cropId).toBe('wheat');
      expect((await h.repo().postById(p2.id))?.cropId).toBeUndefined();
      expect(await h.repo().postById('nope')).toBeNull();
      expect((await h.repo().listPosts({}, 10)).map((p) => p.id)).toEqual([p3.id, p2.id, p1.id]);
      expect((await h.repo().listPosts({}, 2)).map((p) => p.id)).toEqual([p3.id, p2.id]);
      expect((await h.repo().listPosts({ visible: true }, 10)).map((p) => p.id)).toEqual([p3.id, p1.id]);
      expect((await h.repo().listPosts({ authorId: A }, 10)).map((p) => p.id)).toEqual([p3.id, p1.id]);
      expect((await h.repo().listPosts({ reported: true }, 10)).map((p) => p.id)).toEqual([p3.id]);
      expect((await h.repo().listPosts({ hidden: true }, 10)).map((p) => p.id)).toEqual([p2.id]);
      expect(await h.repo().countPostsSince(A, t('2026-10-02T00:00:00Z'))).toBe(1);
    });

    it('updates reports and hidden, and keeps likes unique', async () => {
      const p = await h.repo().createPost(post());
      const u = await h.repo().updatePost(p.id, { hidden: true, reports: [{ farmerId: B, reason: 'offensive', at: t('2026-10-02T05:00:00Z') }] });
      expect(u).toMatchObject({ hidden: true, reports: [{ farmerId: B, reason: 'offensive' }] });
      expect(u?.reports[0]?.at.toISOString()).toBe('2026-10-02T05:00:00.000Z');
      expect(await h.repo().updatePost('f'.repeat(24), { hidden: true })).toBeNull();
      expect((await h.repo().setLike(p.id, B, true))?.likes).toEqual([B]);
      expect((await h.repo().setLike(p.id, B, true))?.likes).toEqual([B]);
      expect((await h.repo().setLike(p.id, A, true))?.likes.sort()).toEqual([A, B]);
      expect((await h.repo().setLike(p.id, B, false))?.likes).toEqual([A]);
      expect(await h.repo().setLike('f'.repeat(24), A, true)).toBeNull();
    });

    it('stores comments oldest first, counts them, and deletes them with the post or by author', async () => {
      const p = await h.repo().createPost(post());
      const q = await h.repo().createPost(post());
      const c2 = await h.repo().addComment({ postId: p.id, authorId: B, text: 'Second', createdAt: t('2026-10-02T06:00:00Z') });
      const c1 = await h.repo().addComment({ postId: p.id, authorId: A, text: 'First', createdAt: t('2026-10-02T05:00:00Z') });
      await h.repo().addComment({ postId: q.id, authorId: B, text: 'Other', createdAt: t('2026-10-02T05:00:00Z') });
      expect((await h.repo().commentById(c1.id))?.text).toBe('First');
      expect((await h.repo().listComments(p.id, 10)).map((c) => c.id)).toEqual([c1.id, c2.id]);
      const counts = await h.repo().countComments([p.id, q.id, 'bad']);
      expect([counts.get(p.id), counts.get(q.id), counts.get('bad')]).toEqual([2, 1, undefined]);
      expect(await h.repo().deleteComment(c1.id)).toBe(true);
      expect(await h.repo().deleteComment(c1.id)).toBe(false);
      await h.repo().deleteCommentsBy(B);
      expect((await h.repo().countComments([p.id, q.id])).size).toBe(0);
      await h.repo().addComment({ postId: p.id, authorId: A, text: 'Again', createdAt: t('2026-10-03T05:00:00Z') });
      expect(await h.repo().deletePost(p.id)).toBe(true);
      expect(await h.repo().deletePost(p.id)).toBe(false);
      expect(await h.repo().listComments(p.id, 10)).toEqual([]);
      expect(await h.repo().postById(q.id)).not.toBeNull();
    });
  });
}

contract('in memory', async () => {
  let repo = new InMemoryCommunityRepo();
  return { repo: () => repo, reset: async () => void (repo = new InMemoryCommunityRepo()) };
});

const uri = process.env.TEST_MONGODB_URI;
contract(
  'mongo',
  async () => {
    if (!uri || !/test/i.test(uri)) throw new Error('TEST_MONGODB_URI must point at a database whose name contains "test"');
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    await Promise.all([PostModel.init(), CommentModel.init()]);
    const repo = new MongoCommunityRepo();
    return {
      repo: () => repo,
      reset: async () => void (await Promise.all([PostModel.deleteMany({}), CommentModel.deleteMany({})])),
      close: () => mongoose.disconnect(),
    };
  },
  !uri,
);
