import { DISTRICTS, PROVINCES, addDays, isNoticeActive, type AdminNoticeDto, type NoticeInput, type NoticeType } from '@agrixore/shared';

export const NOTICE_TYPE_LABEL: Record<NoticeType, string> = {
  weather: 'Weather warning',
  pest: 'Pest / disease alert',
  water: 'Canal water schedule',
  price: 'Price / mandi news',
  scheme: 'Government scheme',
  scam: 'Fake product / scam warning',
  advice: 'Season advice',
  event: 'Event / training',
};

/** How long each type is usually shown. Only a starting point: the admin can change the dates. */
export const DEFAULT_DAYS: Record<NoticeType, number> = { weather: 3, pest: 14, water: 7, price: 14, scheme: 30, scam: 30, advice: 30, event: 7 };

export function blankNotice(today: string, type: NoticeType = 'weather'): NoticeInput {
  return {
    status: 'draft', type, title: { en: '', ur: '' }, body: { en: '', ur: '' }, districtIds: [], provinces: [], crops: [],
    urgent: false, sourceName: '', sourceUrl: '', startsOn: today, endsOn: addDays(today, DEFAULT_DAYS[type]),
  };
}

export function inputOf(n: AdminNoticeDto): NoticeInput {
  return {
    status: n.status, type: n.type, title: n.title, body: n.body, districtIds: n.districtIds, provinces: n.provinces, crops: n.crops,
    urgent: n.urgent, sourceName: n.sourceName, sourceUrl: n.sourceUrl ?? '', startsOn: n.startsOn, endsOn: n.endsOn, ...(n.link ? { link: n.link } : {}),
  };
}

/** "All Pakistan", "Punjab", or "Vehari, Multan". */
export function areaSummary(n: Pick<NoticeInput, 'districtIds' | 'provinces'>, lang: 'en' | 'ur' = 'en'): string {
  const names = [
    ...n.provinces.map((id) => PROVINCES.find((p) => p.id === id)?.name[lang] ?? id),
    ...n.districtIds.map((id) => DISTRICTS.find((d) => d.id === id)?.name[lang] ?? id),
  ];
  if (names.length === 0) return lang === 'en' ? 'All Pakistan' : 'پورا پاکستان';
  return names.join(lang === 'en' ? ', ' : '، ');
}

export type NoticeState = 'draft' | 'scheduled' | 'live' | 'ended';
/** What farmers see right now: nothing (draft, ended, not started yet) or the notice (live). */
export function noticeState(n: Pick<AdminNoticeDto, 'status' | 'startsOn' | 'endsOn'>, today: string): NoticeState {
  if (n.status === 'draft') return 'draft';
  if (n.endsOn < today) return 'ended';
  return isNoticeActive(n, today) ? 'live' : 'scheduled';
}
