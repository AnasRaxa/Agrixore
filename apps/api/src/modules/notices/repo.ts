import type { AdminNoticeDto, NoticeDto, NoticeInput, NoticeStatus } from '@agrixore/shared';

/** Most notices sent to farmers at once (newest first). */
export const MAX_PUBLIC_NOTICES = 200;

export interface NoticeRepo {
  /** Published notices that have not ended by `today` (YYYY-MM-DD), newest first. Ones starting later are included so phones have them offline. */
  listPublic(today: string): Promise<NoticeDto[]>;
  /** Every notice for the dashboard, most recently changed first. */
  listAll(filter: { status?: NoticeStatus }): Promise<AdminNoticeDto[]>;
  create(input: NoticeInput, editor: string, now: Date): Promise<AdminNoticeDto>;
  /** null when there is no such notice. `publishedAt` is set the first time it is published and then kept. */
  update(id: string, input: NoticeInput, editor: string, now: Date): Promise<AdminNoticeDto | null>;
  delete(id: string): Promise<boolean>;
}

/** The farmer-facing view of a stored notice. */
export function toPublic(n: AdminNoticeDto): NoticeDto {
  return {
    id: n.id, type: n.type, title: n.title, body: n.body, districtIds: n.districtIds, provinces: n.provinces, crops: n.crops, urgent: n.urgent,
    sourceName: n.sourceName, ...(n.sourceUrl ? { sourceUrl: n.sourceUrl } : {}), startsOn: n.startsOn, endsOn: n.endsOn, ...(n.link ? { link: n.link } : {}),
    publishedAt: n.publishedAt ?? n.updatedAt, updatedAt: n.updatedAt,
  };
}
