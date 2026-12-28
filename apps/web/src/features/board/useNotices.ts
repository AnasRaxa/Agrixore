import { useLiveQuery } from 'dexie-react-hooks';
import { useQuery } from '@tanstack/react-query';
import { rankNotices, todayInPakistan, type ApiEnvelope, type FarmerArea, type NoticeDto } from '@agrixore/shared';
import { noticeRepo } from '../../db/notices';
import { useSettings } from '../../db/settings';
import { apiBase } from '../../lib/apiBase';
import { NEAR_DISTRICT_MAX_KM, findPlace, nearestPlace } from '../../lib/locations';
import { useOnline } from '../../lib/online';

/** The farmer's area from the saved location: a listed district, or the nearest one to a GPS position. Stays on the phone. */
export function useFarmerArea(): FarmerArea {
  const place = useSettings((s) => s.place);
  const crops = useSettings((s) => s.crops);
  if (!place) return { districtId: null, crops };
  if (place.source === 'list' && findPlace(place.id)) return { districtId: place.id, crops };
  const near = nearestPlace(place.lat, place.lon);
  return { districtId: near && near.km <= NEAR_DISTRICT_MAX_KM ? near.place.id : null, lat: place.lat, lon: place.lon, crops };
}

/**
 * Kisan Board notices, offline-first: the saved copy is shown at once and refreshed in the background when online.
 * `all` = also notices for other areas (at the end).
 */
export function useNotices(all = false) {
  const online = useOnline();
  const api = apiBase();
  const area = useFarmerArea();
  const cached = useLiveQuery(async () => ({ record: await noticeRepo.get() }), []);

  const query = useQuery({
    queryKey: ['notices'],
    enabled: online && api !== null,
    staleTime: 15 * 60_000,
    retry: 1,
    queryFn: async ({ signal }) => {
      const res = await fetch(`${api ?? ''}/api/v1/notices`, { signal });
      if (!res.ok) throw new Error(`Notices request failed (${res.status})`);
      await noticeRepo.put(((await res.json()) as ApiEnvelope<NoticeDto[]>).data);
      return true;
    },
  });

  const record = cached?.record;
  const notices = rankNotices(record?.notices ?? [], area, todayInPakistan(), all);
  const seenAt = record?.seenAt ?? '';
  return {
    notices,
    newCount: notices.filter((n) => n.publishedAt > seenAt).length,
    isNew: (n: NoticeDto) => n.publishedAt > seenAt,
    fetchedAt: record?.fetchedAt ?? null,
    loading: cached === undefined || (query.isPending && query.fetchStatus === 'fetching' && !record),
    online,
    isError: query.isError,
    hasArea: area.districtId !== null || area.lat !== undefined,
  };
}
