import { DISTRICTS, type ProvinceId } from './districts';
import type { Lang2 } from './types';

/** Kisan Board: short notices the admin posts for farmers (weather warnings, pest alerts, schemes...). */

export const NOTICE_TYPES = ['weather', 'pest', 'water', 'price', 'scheme', 'scam', 'advice', 'event'] as const;
export type NoticeType = (typeof NOTICE_TYPES)[number];

/** In-app screens a notice can open. */
export const NOTICE_LINKS = ['mandi', 'scan', 'weather'] as const;
export type NoticeLink = (typeof NOTICE_LINKS)[number];

export const NOTICE_LIMITS = { title: 100, body: 600, sourceName: 100, maxDays: 366 } as const;
/** A district within this distance of the farmer counts as "nearby". */
export const NEARBY_KM = 100;

export interface NoticeContent {
  type: NoticeType;
  title: Lang2;
  body: Lang2;
  /** Districts it is for. Empty together with `provinces` = all of Pakistan. */
  districtIds: string[];
  provinces: ProvinceId[];
  /** Crop ids it is most useful for (ranked higher for farmers who grow them). Empty = every crop. */
  crops: string[];
  /** Weather or pest warnings that need action now. Shown first in their area. */
  urgent: boolean;
  /** Who the information comes from, for example "Pakistan Meteorological Department". Always shown. */
  sourceName: string;
  sourceUrl?: string;
  /** First and last day it is shown (YYYY-MM-DD, Pakistan time). Expired notices are hidden automatically. */
  startsOn: string;
  endsOn: string;
  link?: NoticeLink;
}

/** A notice as farmers get it: published and not expired. */
export interface NoticeDto extends NoticeContent {
  id: string;
  /** ISO timestamp of when it was first published. */
  publishedAt: string;
  updatedAt: string;
}

export type NoticeStatus = 'draft' | 'published';
export interface AdminNoticeDto extends NoticeContent {
  id: string;
  status: NoticeStatus;
  publishedAt: string | null;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}
export interface NoticeInput extends NoticeContent { status: NoticeStatus }

/** Where the farmer is, as far as the phone knows. Nothing here leaves the phone. */
export interface FarmerArea {
  districtId: string | null;
  lat?: number;
  lon?: number;
  crops: readonly string[];
}

/** How close a notice is to the farmer. Lower is closer; `other` notices are only shown in the "All" view. */
export const RELEVANCE = { urgentHere: 0, here: 1, nearby: 2, province: 3, everywhere: 4, other: 5 } as const;
export type Relevance = (typeof RELEVANCE)[keyof typeof RELEVANCE];

/** True while the notice should be shown on `today` (YYYY-MM-DD). */
export const isNoticeActive = (n: Pick<NoticeContent, 'startsOn' | 'endsOn'>, today: string): boolean => n.startsOn <= today && today <= n.endsOn;

function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

export function relevanceOf(n: Pick<NoticeContent, 'districtIds' | 'provinces' | 'urgent'>, farmer: FarmerArea): Relevance {
  const home = DISTRICTS.find((d) => d.id === farmer.districtId);
  const lat = farmer.lat ?? home?.lat;
  const lon = farmer.lon ?? home?.lon;
  if (home && n.districtIds.includes(home.id)) return n.urgent ? RELEVANCE.urgentHere : RELEVANCE.here;
  if (lat !== undefined && lon !== undefined) {
    const near = n.districtIds.some((id) => {
      const d = DISTRICTS.find((x) => x.id === id);
      return d !== undefined && distanceKm(lat, lon, d.lat, d.lon) <= NEARBY_KM;
    });
    if (near) return n.urgent ? RELEVANCE.urgentHere : RELEVANCE.nearby;
  }
  if (home && n.provinces.includes(home.province)) return RELEVANCE.province;
  if (n.districtIds.length === 0 && n.provinces.length === 0) return RELEVANCE.everywhere;
  return RELEVANCE.other;
}

/**
 * "My area first": urgent notices for the farmer's own or nearby districts, then the own district, nearby districts,
 * the province, all of Pakistan, and (only when `includeOther`) notices for other areas. Inside each group, notices for a
 * crop the farmer grows come first, then the newest. Expired and not-yet-started notices are dropped.
 */
export function rankNotices<T extends Pick<NoticeDto, 'districtIds' | 'provinces' | 'urgent' | 'crops' | 'startsOn' | 'endsOn' | 'publishedAt'>>(
  notices: readonly T[],
  farmer: FarmerArea,
  today: string,
  includeOther = false,
): Array<T & { relevance: Relevance }> {
  const cropMatch = (n: T) => (n.crops.length > 0 && n.crops.some((c) => farmer.crops.includes(c)) ? 0 : 1);
  return notices
    .filter((n) => isNoticeActive(n, today))
    .map((n) => ({ ...n, relevance: relevanceOf(n, farmer) }))
    .filter((n) => includeOther || n.relevance !== RELEVANCE.other)
    .sort((a, b) => a.relevance - b.relevance || cropMatch(a) - cropMatch(b) || b.publishedAt.localeCompare(a.publishedAt));
}
