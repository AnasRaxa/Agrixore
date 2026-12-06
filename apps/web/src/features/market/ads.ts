import { DISTRICTS, type AdCategory, type AdDto, type AdKind } from '@agrixore/shared';
import { distanceKm } from '../../lib/locations';

export interface Origin { lat: number; lon: number }
export interface AdFilters { category: AdCategory | null; kind: AdKind | null; districtId: string | null; query: string }

/** Distance from the farmer to the ad's district, in whole km, or null when either place is unknown. */
export function kmToAd(ad: Pick<AdDto, 'districtId'>, origin: Origin | null): number | null {
  const d = DISTRICTS.find((x) => x.id === ad.districtId);
  return origin && d ? Math.round(distanceKm(origin.lat, origin.lon, d.lat, d.lon)) : null;
}

/** Nearest district first; within a district (or without a location) the newest ad first. */
export function sortNearest<T extends Pick<AdDto, 'districtId' | 'postedAt'>>(ads: readonly T[], origin: Origin | null): T[] {
  const km = (a: T) => kmToAd(a, origin) ?? 0;
  return [...ads].sort((a, b) => km(a) - km(b) || b.postedAt.localeCompare(a.postedAt));
}

export function filterAds<T extends Pick<AdDto, 'category' | 'kind' | 'districtId' | 'title' | 'description' | 'place'>>(ads: readonly T[], f: AdFilters): T[] {
  const words = f.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return ads.filter((a) => {
    if (f.category && a.category !== f.category) return false;
    if (f.kind && a.kind !== f.kind) return false;
    if (f.districtId && a.districtId !== f.districtId) return false;
    const text = `${a.title} ${a.description} ${a.place ?? ''}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** "12,500" or "", for the price box. Only digits are kept. */
export const parsePrice = (s: string): number | null => {
  const digits = s.replace(/[,\s]/g, '');
  return /^\d{1,9}$/.test(digits) ? Number(digits) : null;
};
