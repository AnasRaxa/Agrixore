import type { Lang2 } from './types';

/** API shapes for the mandi (market price) endpoints. Shared by apps/api and apps/web. */
export interface CommodityDto { id: string; name: Lang2; unit: string }
export interface MarketDto { id: string; name: Lang2; districtId: string }

export interface MandiPriceDto {
  commodityId: string;
  marketId: string;
  districtId: string;
  /** ISO date (YYYY-MM-DD) of the market day. null only for sample rows. */
  marketDate: string | null;
  min: number;
  modal: number;
  max: number;
  /** e.g. "PKR/40kg" */
  unit: string;
  currency: 'PKR';
  /** Where the number came from. Always shown to maintainers; never hide it. */
  source: string;
  /** true = made-up preview data. Clients MUST label it and never use it for alerts. */
  sample: boolean;
}

export interface ApiMeta { page?: number; pageSize?: number; total?: number }
export interface ApiEnvelope<T> { data: T; meta?: ApiMeta }
export interface ApiErrorBody { error: { code: string; message: string; details?: unknown } }

/**
 * Real prices win over sample rows: when a commodity has at least one real price in a district,
 * sample rows for that commodity and district are dropped, so a farmer never sees a made-up number
 * next to a real one. Used by the API and again by the app (for prices cached by older versions).
 */
export function preferRealPrices<T extends { commodityId: string; districtId: string; sample: boolean }>(rows: readonly T[]): T[] {
  const real = new Set(rows.filter((r) => !r.sample).map((r) => `${r.commodityId}|${r.districtId}`));
  return rows.filter((r) => !r.sample || !real.has(`${r.commodityId}|${r.districtId}`));
}
