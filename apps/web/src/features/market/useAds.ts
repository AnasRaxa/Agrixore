import { useLiveQuery } from 'dexie-react-hooks';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdDto, MyAdDto } from '@agrixore/shared';
import { marketCacheRepo } from '../../db/market';
import { hasApi } from '../../lib/apiBase';
import { useOnline } from '../../lib/online';
import { marketCall, sellerCall } from './api';
import { useAccount } from './useAccount';

/** Every live ad, offline-first: the saved copy shows at once and is refreshed in the background when online. */
export function useMarketAds() {
  const online = useOnline();
  const cached = useLiveQuery(async () => ({ r: await marketCacheRepo.ads() }), []);
  const query = useQuery({
    queryKey: ['market', 'ads'],
    enabled: online && hasApi(),
    staleTime: 5 * 60_000,
    retry: 1,
    queryFn: async ({ signal }) => {
      await marketCacheRepo.putAds(await marketCall<AdDto[]>('GET', '/ads', { signal }));
      return true;
    },
  });
  const r = cached?.r;
  return {
    ads: r?.ads ?? [],
    fetchedAt: r?.fetchedAt ?? null,
    loading: cached === undefined || (!r && query.fetchStatus === 'fetching'),
    online,
    isError: query.isError,
  };
}

/** One ad: from the saved list, or from the server (for example when opened from a shared link). */
export function useAd(id: string) {
  const { ads, loading } = useMarketAds();
  const online = useOnline();
  const saved = ads.find((a) => a.id === id);
  const query = useQuery({
    queryKey: ['market', 'ad', id],
    enabled: online && !loading && !saved,
    retry: false,
    queryFn: ({ signal }) => marketCall<AdDto>('GET', `/ads/${encodeURIComponent(id)}`, { signal }),
  });
  return { ad: saved ?? query.data ?? null, loading: loading || (!saved && query.isPending && query.fetchStatus === 'fetching'), error: query.error, online };
}

/** The signed-in seller's own ads (also kept for offline viewing). */
export function useMyAds() {
  const online = useOnline();
  const { account } = useAccount();
  const cached = useLiveQuery(async () => ({ r: await marketCacheRepo.mine() }), []);
  const query = useQuery({
    queryKey: ['market', 'mine', account?.id],
    enabled: online && !!account,
    retry: 1,
    queryFn: async () => {
      await marketCacheRepo.putMine(await sellerCall<MyAdDto[]>('GET', '/my/ads'));
      return true;
    },
  });
  const r = cached?.r;
  return { ads: r?.mine ?? [], fetchedAt: r?.fetchedAt ?? null, loading: cached === undefined || (!r && query.fetchStatus === 'fetching'), online, isError: query.isError };
}

/** After a change: download the seller's ads and the public list again. */
export function useRefreshMarket() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['market'] });
}
