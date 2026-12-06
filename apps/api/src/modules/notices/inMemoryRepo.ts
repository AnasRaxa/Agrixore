import type { AdminNoticeDto, NoticeDto, NoticeInput, NoticeStatus } from '@agrixore/shared';
import { MAX_PUBLIC_NOTICES, toPublic, type NoticeRepo } from './repo';

/** Used without a database (local development, tests). Same behaviour as the Mongo repo. */
export class InMemoryNoticeRepo implements NoticeRepo {
  private notices: AdminNoticeDto[] = [];
  private seq = 0;

  async listPublic(today: string): Promise<NoticeDto[]> {
    return this.notices
      .filter((n) => n.status === 'published' && n.endsOn >= today)
      .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))
      .slice(0, MAX_PUBLIC_NOTICES)
      .map(toPublic);
  }

  async listAll(filter: { status?: NoticeStatus }): Promise<AdminNoticeDto[]> {
    return this.notices.filter((n) => !filter.status || n.status === filter.status).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id));
  }

  async create(input: NoticeInput, editor: string, now: Date): Promise<AdminNoticeDto> {
    const at = now.toISOString();
    const notice: AdminNoticeDto = {
      ...copy(input), id: (++this.seq).toString(16).padStart(24, '0'),
      publishedAt: input.status === 'published' ? at : null, createdBy: editor, updatedBy: editor, createdAt: at, updatedAt: at,
    };
    this.notices.push(notice);
    return { ...notice };
  }

  async update(id: string, input: NoticeInput, editor: string, now: Date): Promise<AdminNoticeDto | null> {
    const at = this.notices.findIndex((n) => n.id === id);
    const current = this.notices[at];
    if (!current) return null;
    const time = now.toISOString();
    const next: AdminNoticeDto = {
      ...current, ...copy(input), id,
      publishedAt: current.publishedAt ?? (input.status === 'published' ? time : null), updatedBy: editor, updatedAt: time,
    };
    if (!input.sourceUrl) delete next.sourceUrl;
    if (!input.link) delete next.link;
    this.notices[at] = next;
    return { ...next };
  }

  async delete(id: string): Promise<boolean> {
    const before = this.notices.length;
    this.notices = this.notices.filter((n) => n.id !== id);
    return this.notices.length < before;
  }
}

/** Copies arrays and names so later edits never change a stored notice. Leaves out empty optional fields. */
function copy(i: NoticeInput): NoticeInput {
  return {
    status: i.status, type: i.type, title: { ...i.title }, body: { ...i.body }, districtIds: [...i.districtIds], provinces: [...i.provinces], crops: [...i.crops],
    urgent: i.urgent, sourceName: i.sourceName, startsOn: i.startsOn, endsOn: i.endsOn,
    ...(i.sourceUrl ? { sourceUrl: i.sourceUrl } : {}), ...(i.link ? { link: i.link } : {}),
  };
}
