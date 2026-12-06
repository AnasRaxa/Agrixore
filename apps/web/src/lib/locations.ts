import { DISTRICTS, type District } from '@agrixore/shared';
import { i18n } from '../i18n';

export type PlaceOption = District;

export const PLACES: PlaceOption[] = [...DISTRICTS];

/** Beyond this distance the nearest listed district is not a useful name for a GPS position. */
export const NEAR_DISTRICT_MAX_KM = 60;

export function findPlace(id: string): PlaceOption | undefined {
  return PLACES.find((p) => p.id === id);
}

/** Great-circle distance in km (haversine). */
export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

/** Nearest listed district, worked out on the phone (no network, so it also works offline). */
export function nearestPlace(lat: number, lon: number): { place: PlaceOption; km: number } | null {
  let best: { place: PlaceOption; km: number } | null = null;
  for (const place of PLACES) {
    const km = distanceKm(lat, lon, place.lat, place.lon);
    if (!best || km < best.km) best = { place, km };
  }
  return best;
}

/**
 * A place from the phone's GPS. Coordinates are rounded to about 1 km (privacy and cache friendliness).
 * The name says which district it is near, so a wrong GPS fix is easy to spot.
 */
export function gpsPlace(lat: number, lon: number) {
  const rLat = Math.round(lat * 100) / 100;
  const rLon = Math.round(lon * 100) / 100;
  const near = nearestPlace(lat, lon);
  const nameIn = (lang: 'en' | 'ur') => {
    const t = i18n.getFixedT(lang);
    return near && near.km <= NEAR_DISTRICT_MAX_KM
      ? t('place.near', { district: near.place.name[lang], km: Math.round(near.km) })
      : t('place.coords', { lat: rLat.toFixed(2), lon: rLon.toFixed(2) });
  };
  return { id: 'gps', name: { en: nameIn('en'), ur: nameIn('ur') }, lat: rLat, lon: rLon, source: 'gps' as const };
}

export type GpsProblem = 'denied' | 'unavailable' | 'timeout' | 'insecure' | 'unsupported';

/** Turns a Geolocation error code into the reason shown to the farmer. */
export function gpsProblem(code: number | null, secure: boolean): GpsProblem {
  if (!secure) return 'insecure';
  if (code === 1) return 'denied';
  if (code === 3) return 'timeout';
  if (code === null) return 'unsupported';
  return 'unavailable';
}
