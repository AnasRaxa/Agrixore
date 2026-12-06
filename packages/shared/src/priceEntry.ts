import type { MandiPriceDto } from './mandi';
import type { Lang2 } from './types';

/** Plain types, constants and rules for admin-managed mandi data. No dependencies, so the farmer app bundle stays small. */

/**
 * Crops the catalog starts with when it is empty. After that the admin adds, renames, hides or deletes crops.
 * Names here are the same ones the farmer app already used.
 */
export const DEFAULT_COMMODITIES: ReadonlyArray<{ id: string; name: Lang2 }> = [
  { id: 'wheat', name: { en: 'Wheat', ur: 'گندم' } },
  { id: 'rice', name: { en: 'Rice', ur: 'چاول' } },
  { id: 'maize', name: { en: 'Corn', ur: 'مکئی' } },
  { id: 'cotton', name: { en: 'Cotton', ur: 'کپاس' } },
  { id: 'onion', name: { en: 'Onion', ur: 'پیاز' } },
  { id: 'potato', name: { en: 'Potato', ur: 'آلو' } },
  { id: 'tomato', name: { en: 'Tomato', ur: 'ٹماٹر' } },
];

/** Units a crop's price can be quoted in. The first is the default (one maund). */
export const MANDI_UNITS = ['PKR/40kg', 'PKR/kg', 'PKR/100kg', 'PKR/dozen'] as const;
export type MandiUnit = (typeof MANDI_UNITS)[number];
/** All default crops are priced per 40 kg (one maund). */
export const MANDI_UNIT: MandiUnit = 'PKR/40kg';

export const MAX_PRICE_PKR = 1_000_000;
/** Most prices one save request may carry. */
export const MAX_BATCH = 200;
export const PASSWORD_MIN_LENGTH = 12;
export const MANUAL_SOURCE = 'manual';
/** Longest crop or mandi name, in either language. */
export const MAX_NAME_LENGTH = 60;

/**
 * Turns an English name into an id: "Vehari Grain Market" -> "vehari-grain-market".
 * Returns '' when the name has no English letters or digits.
 */
export function slugify(name: string): string {
  return name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
}

/** A mandi's id: its district, then its English name ("vehari-grain-market" in Vehari -> "vehari-grain-market", "Ghalla Mandi" in Multan -> "multan-ghalla-mandi"). */
export function marketIdFor(districtId: string, englishName: string): string {
  const slug = slugify(englishName);
  if (!slug) return '';
  return slug === districtId || slug.startsWith(`${districtId}-`) ? slug : `${districtId}-${slug}`;
}

/** A real calendar date in YYYY-MM-DD form (rejects 2026-02-30 and 10/09/2026). */
export function isRealDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export interface PriceValues { min: number; modal: number; max: number }

/** Why these three prices are not acceptable, or null when they are fine. Used by the API and by the dashboard form. */
export function validatePriceValues(p: PriceValues): string | null {
  for (const v of [p.min, p.modal, p.max]) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return 'Enter a number';
    if (!Number.isInteger(v)) return 'Use whole rupees';
    if (v < 1) return 'Must be at least 1';
    if (v > MAX_PRICE_PKR) return `Must be at most ${MAX_PRICE_PKR}`;
  }
  if (!(p.min <= p.modal && p.modal <= p.max)) return 'Prices must satisfy: lowest ≤ typical ≤ highest';
  return null;
}

/** One price entry: the lowest, most common (modal) and highest price of a crop in one mandi on a market day. */
export interface PriceInput extends PriceValues {
  commodityId: string;
  marketId: string;
  /** YYYY-MM-DD */
  marketDate: string;
}

/** A manually entered price as the admin dashboard sees it. */
export interface AdminPriceDto extends Omit<MandiPriceDto, 'marketDate' | 'sample' | 'source'> {
  /** Identifies the row for delete. */
  id: string;
  marketDate: string;
  source: typeof MANUAL_SOURCE;
  sample: false;
  updatedBy: string;
  /** ISO timestamp. */
  updatedAt: string;
}

/** A crop as the admin manages it. Hidden crops (active: false) and their prices are not shown to farmers. */
export interface AdminCommodityDto {
  id: string;
  name: Lang2;
  unit: string;
  active: boolean;
  /** Saved manual prices for this crop. A crop with prices can be hidden but not deleted. */
  priceCount: number;
}

/** A mandi as the admin manages it. */
export interface AdminMarketDto {
  id: string;
  name: Lang2;
  districtId: string;
  active: boolean;
  priceCount: number;
}

export interface CommodityInput { name: Lang2; unit: MandiUnit; active: boolean }
export interface MarketInput { name: Lang2; districtId: string; active: boolean }

export type AdminRole = 'admin';
export interface AdminProfile { id: string; email: string; role: AdminRole }

/** What the dashboard overview shows. */
export interface PriceSummary {
  /** Today in Pakistan, YYYY-MM-DD. */
  today: string;
  totalEntries: number;
  entriesToday: number;
  lastUpdatedAt: string | null;
  /** Shown (active) mandis. */
  marketCount: number;
  /** Per shown crop: its newest manual price date, and how many shown mandis have a price from the last 7 days. */
  commodities: Array<{ commodityId: string; name: Lang2; latestMarketDate: string | null; marketsCovered: number }>;
}
