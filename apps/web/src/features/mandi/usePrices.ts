import { useLiveQuery } from 'dexie-react-hooks';
import { useQuery } from '@tanstack/react-query';
import { DEFAULT_COMMODITIES, MANDI_UNIT, type ApiEnvelope, type CommodityDto, type MandiPriceDto, type MarketDto } from '@agrixore/shared';
import { db } from '../../db/db';
import { apiBase } from '../../lib/apiBase';
import { useOnline } from '../../lib/online';
import type { PriceRow } from './types';

/** Crops to offer before the server's list has ever been downloaded (first open offline). */
const BUILT_IN_COMMODITIES: CommodityDto[] = DEFAULT_COMMODITIES.map((c) => ({ ...c, unit: MANDI_UNIT }));

async function getData<T>(url: string, signal: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return ((await res.json()) as ApiEnvelope<T>).data;
}

/**
 * Offline-first: the saved copy shows at once and is refreshed in the background when online.
 * Only real prices are shown: rows flagged `sample` (made-up preview data from old app or server versions) are dropped.
 * Prices, crops and mandis are saved together, so names always match the prices shown.
 */
export function usePrices() {
  const online = useOnline();
  const api = apiBase();
  const cached = useLiveQuery(async () => ({ record: await db.priceCache.get('all') }), []);

  const query = useQuery({
    queryKey: ['mandi', 'all'],
    enabled: online && api !== null,
    staleTime: 30 * 60_000,
    retry: 1,
    queryFn: async ({ signal }) => {
      const base = `${api ?? ''}/api/v1/mandi`;
      const [prices, commodities, markets] = await Promise.all([
        getData<MandiPriceDto[]>(`${base}/prices/latest`, signal),
        getData<CommodityDto[]>(`${base}/commodities`, signal),
        getData<MarketDto[]>(`${base}/markets`, signal),
      ]);
      const rows: PriceRow[] = prices.map((r) => ({
        commodityId: r.commodityId, districtId: r.districtId, marketId: r.marketId, min: r.min, modal: r.modal, max: r.max, unit: r.unit, marketDate: r.marketDate, source: r.source, sample: r.sample,
      }));
      await db.priceCache.put({ queryKey: 'all', rows, fetchedAt: Date.now(), commodities, markets });
      return true;
    },
  });

  const record = cached?.record;
  const rows = (record?.rows ?? []).filter((r) => !r.sample);
  return {
    rows,
    /** The server's crop list once downloaded; the built-in list before that. */
    commodities: record?.commodities?.length ? record.commodities : BUILT_IN_COMMODITIES,
    markets: record?.markets ?? [],
    fetchedAt: record?.fetchedAt ?? null,
    /** First download still running (nothing saved yet). */
    loading: !record && query.isFetching,
    online,
    isError: query.isError,
  };
}
