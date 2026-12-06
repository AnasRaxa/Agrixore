import { useLiveQuery } from 'dexie-react-hooks';
import { useQuery } from '@tanstack/react-query';
import { DEFAULT_COMMODITIES, MANDI_UNIT, preferRealPrices, type ApiEnvelope, type CommodityDto, type MandiPriceDto, type MarketDto } from '@agrixore/shared';
import { db } from '../../db/db';
import { useOnline } from '../../lib/online';
import { SAMPLE_ROWS } from './sample';
import type { PriceRow } from './types';

/** Crops to offer before the server's list has ever been downloaded (no backend yet, or first open offline). */
const BUILT_IN_COMMODITIES: CommodityDto[] = DEFAULT_COMMODITIES.map((c) => ({ ...c, unit: MANDI_UNIT }));

async function getData<T>(url: string, signal: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return ((await res.json()) as ApiEnvelope<T>).data;
}

/**
 * Offline-first. Without a backend (no VITE_API_BASE_URL) the screen shows clearly labelled sample data.
 * With a backend, the API flags its own preview rows (sample: true) and the screen labels those too.
 * Prices, crops and mandis are saved together, so names always match the prices shown.
 */
export function usePrices() {
  const online = useOnline();
  const apiBase = import.meta.env.VITE_API_BASE_URL;
  const cached = useLiveQuery(async () => ({ record: await db.priceCache.get('all') }), []);

  const query = useQuery({
    queryKey: ['mandi', 'all'],
    enabled: online && !!apiBase,
    staleTime: 30 * 60_000,
    retry: 1,
    queryFn: async ({ signal }) => {
      const base = `${apiBase}/api/v1/mandi`;
      const [prices, commodities, markets] = await Promise.all([
        getData<MandiPriceDto[]>(`${base}/prices/latest`, signal),
        getData<CommodityDto[]>(`${base}/commodities`, signal),
        getData<MarketDto[]>(`${base}/markets`, signal),
      ]);
      const rows: PriceRow[] = prices.map((r) => ({
        commodityId: r.commodityId, districtId: r.districtId, marketId: r.marketId, min: r.min, modal: r.modal, max: r.max, unit: r.unit, marketDate: r.marketDate, sample: r.sample,
      }));
      await db.priceCache.put({ queryKey: 'all', rows, fetchedAt: Date.now(), commodities, markets });
      return true;
    },
  });

  const record = cached?.record;
  // Also applied here for prices cached before the API hid sample rows next to real ones.
  const rows = preferRealPrices(record?.rows ?? SAMPLE_ROWS);
  return {
    rows,
    /** The server's crop list once downloaded; the built-in list before that. */
    commodities: record?.commodities?.length ? record.commodities : BUILT_IN_COMMODITIES,
    markets: record?.markets ?? [],
    fetchedAt: record?.fetchedAt ?? null,
    /** Every row is sample data (no backend yet, or no real prices entered). */
    allSample: rows.every((r) => r.sample),
    online,
    isError: query.isError,
  };
}
