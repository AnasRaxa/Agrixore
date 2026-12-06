import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { NoticeInput } from '@agrixore/shared';
import { InMemoryNoticeRepo } from './inMemoryRepo';
import { MongoNoticeRepo, NoticeModel } from './mongoRepo';
import type { NoticeRepo } from './repo';

/** Test text only. These are not real notices. */
const input = (over: Partial<NoticeInput> = {}): NoticeInput => ({
  status: 'published', type: 'pest', title: { en: 'T', ur: 'ٹ' }, body: { en: 'B', ur: 'ب' }, districtIds: ['multan'], provinces: [], crops: ['cotton'],
  urgent: false, sourceName: 'Test source', startsOn: '2026-10-11', endsOn: '2026-10-20', ...over,
});
const t = (iso: string) => new Date(iso);

function contract(label: string, make: () => Promise<{ repo: NoticeRepo; reset: () => Promise<void>; close?: () => Promise<void> }>, skip = false) {
  describe.skipIf(skip)(`notice repo contract: ${label}`, () => {
    let h: Awaited<ReturnType<typeof make>>;
    beforeAll(async () => {
      h = await make();
    });
    beforeEach(async () => h.reset());
    afterAll(() => h.close?.());

    it('creates a notice with ids, times and editors, and lists it', async () => {
      const n = await h.repo.create(input({ sourceUrl: 'https://example.org/x', link: 'scan' }), 'a@x.co', t('2026-10-11T05:00:00Z'));
      expect(n.id).toMatch(/^[a-f0-9]{24}$/);
      expect(n).toMatchObject({ status: 'published', publishedAt: '2026-10-11T05:00:00.000Z', createdBy: 'a@x.co', updatedBy: 'a@x.co', sourceUrl: 'https://example.org/x', link: 'scan', crops: ['cotton'] });
      expect(await h.repo.listAll({})).toHaveLength(1);
    });
    it('updates, keeps the first publish time, and clears removed optional fields', async () => {
      const n = await h.repo.create(input({ status: 'draft', sourceUrl: 'https://example.org/x', link: 'mandi' }), 'a@x.co', t('2026-10-11T05:00:00Z'));
      expect(n.publishedAt).toBeNull();
      const pub = await h.repo.update(n.id, input(), 'b@x.co', t('2026-10-11T06:00:00Z'));
      expect(pub).toMatchObject({ publishedAt: '2026-10-11T06:00:00.000Z', updatedBy: 'b@x.co', createdBy: 'a@x.co' });
      expect(pub?.sourceUrl).toBeUndefined();
      expect(pub?.link).toBeUndefined();
      const later = await h.repo.update(n.id, input({ status: 'draft' }), 'b@x.co', t('2026-10-12T06:00:00Z'));
      expect(later?.publishedAt).toBe('2026-10-11T06:00:00.000Z');
      expect(await h.repo.update('f'.repeat(24), input(), 'b@x.co', t('2026-10-12T06:00:00Z'))).toBeNull();
      expect(await h.repo.update('nope', input(), 'b@x.co', t('2026-10-12T06:00:00Z'))).toBeNull();
    });
    it('lists for the dashboard by status, most recently changed first', async () => {
      const a = await h.repo.create(input(), 'a@x.co', t('2026-10-11T05:00:00Z'));
      await h.repo.create(input({ status: 'draft' }), 'a@x.co', t('2026-10-11T06:00:00Z'));
      await h.repo.update(a.id, input({ title: { en: 'Changed', ur: 'ب' } }), 'a@x.co', t('2026-10-11T07:00:00Z'));
      expect((await h.repo.listAll({})).map((n) => n.title.en)).toEqual(['Changed', 'T']);
      expect(await h.repo.listAll({ status: 'draft' })).toHaveLength(1);
    });
    it('gives farmers published, not-ended notices, newest first', async () => {
      await h.repo.create(input({ title: { en: 'old', ur: 'ا' } }), 'a@x.co', t('2026-10-10T05:00:00Z'));
      await h.repo.create(input({ title: { en: 'new', ur: 'ا' } }), 'a@x.co', t('2026-10-11T05:00:00Z'));
      await h.repo.create(input({ title: { en: 'draft', ur: 'ا' }, status: 'draft' }), 'a@x.co', t('2026-10-11T05:00:00Z'));
      await h.repo.create(input({ title: { en: 'ended', ur: 'ا' }, startsOn: '2026-10-01', endsOn: '2026-10-14' }), 'a@x.co', t('2026-10-11T05:00:00Z'));
      const list = await h.repo.listPublic('2026-10-15');
      expect(list.map((n) => n.title.en)).toEqual(['new', 'old']);
      expect(list[0]).not.toHaveProperty('status');
      expect(list[0]?.publishedAt).toBe('2026-10-11T05:00:00.000Z');
    });
    it('deletes once', async () => {
      const n = await h.repo.create(input(), 'a@x.co', t('2026-10-11T05:00:00Z'));
      expect(await h.repo.delete(n.id)).toBe(true);
      expect(await h.repo.delete(n.id)).toBe(false);
      expect(await h.repo.delete('not-an-id')).toBe(false);
    });
  });
}

contract('in memory', async () => {
  const h = { repo: new InMemoryNoticeRepo() as NoticeRepo, reset: async () => void (h.repo = new InMemoryNoticeRepo()) };
  return h;
});

const uri = process.env.TEST_MONGODB_URI;
contract(
  'MongoDB',
  async () => {
    if (!uri || !/test/i.test(uri)) throw new Error('TEST_MONGODB_URI must point at a database whose name contains "test"');
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    await NoticeModel.init();
    return { repo: new MongoNoticeRepo(), reset: async () => void (await NoticeModel.deleteMany({})), close: () => mongoose.disconnect() };
  },
  !uri,
);
