import { DISTRICTS, MANDI_UNIT } from '@agrixore/shared';
import { distanceKm } from '../../lib/locations';

export interface Point { lat: number; lon: number }

/** Distance in km from the farmer to a district's centre, or Infinity when either is unknown. */
export function kmToDistrict(from: Point | null | undefined, districtId: string): number {
  const d = DISTRICTS.find((x) => x.id === districtId);
  return from && d ? distanceKm(from.lat, from.lon, d.lat, d.lon) : Number.POSITIVE_INFINITY;
}

/**
 * Nearest first: rows (or district ids) are ordered by the distance of their district from the farmer.
 * Ties keep a stable order by `tieBreak`. Without a location the order is just `tieBreak`. Pure, so it works offline.
 */
export function nearestFirst<T>(items: readonly T[], from: Point | null | undefined, districtOf: (item: T) => string, tieBreak: (item: T) => string): T[] {
  return items
    .map((item) => ({ item, km: kmToDistrict(from, districtOf(item)), key: tieBreak(item) }))
    .sort((a, b) => (a.km === b.km ? a.key.localeCompare(b.key) : a.km - b.km))
    .map((x) => x.item);
}

/** i18n key for a price unit ("PKR/40kg" -> "mandi.units.40kg"). Unknown units fall back to per 40 kg, the unit older data used. */
export function unitKey(unit: string | undefined): string {
  const known = ['PKR/40kg', 'PKR/kg', 'PKR/100kg', 'PKR/dozen'];
  return `mandi.units.${(known.includes(unit ?? '') ? (unit as string) : MANDI_UNIT).slice(4)}`;
}
