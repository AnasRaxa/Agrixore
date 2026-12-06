import type { NoticeDto } from '@agrixore/shared';
import { db } from './db';

const KEY = 'all';

/** Repository for the Kisan Board: the downloaded notices and how far the farmer has read. */
export const noticeRepo = {
  get: () => db.noticeCache.get(KEY),
  /** Saves a fresh download and keeps the "seen" mark. */
  put: (notices: NoticeDto[], fetchedAt = Date.now()) =>
    db.transaction('rw', db.noticeCache, async () => {
      const seenAt = (await db.noticeCache.get(KEY))?.seenAt;
      await db.noticeCache.put({ key: KEY, notices, fetchedAt, ...(seenAt ? { seenAt } : {}) });
    }),
  /** Remembers that every notice published up to `iso` has been seen. */
  markSeen: (iso: string) =>
    db.transaction('rw', db.noticeCache, async () => {
      const current = await db.noticeCache.get(KEY);
      if (current && (!current.seenAt || current.seenAt < iso)) await db.noticeCache.put({ ...current, seenAt: iso });
    }),
};
