import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DISTRICTS, MANDI_UNITS, type AdminCommodityDto, type AdminMarketDto, type MandiUnit } from '@agrixore/shared';
import { api } from './api';

export const COMMODITIES_KEY = ['catalog', 'commodities'] as const;
export const MARKETS_KEY = ['catalog', 'markets'] as const;

export const useCommodities = () => useQuery({ queryKey: COMMODITIES_KEY, queryFn: api.commodities });
export const useMarkets = () => useQuery({ queryKey: MARKETS_KEY, queryFn: api.markets });

/** After a crop or mandi changes, the lists, the prices and the summary may all show it. */
export function useRefreshCatalog() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['catalog'] });
    void qc.invalidateQueries({ queryKey: ['prices'] });
    void qc.invalidateQueries({ queryKey: ['summary'] });
  };
}

export const districtLabel = (id: string): string => DISTRICTS.find((d) => d.id === id)?.name.en ?? id;
export { DISTRICTS, MANDI_UNITS };

export const UNIT_LABEL: Record<MandiUnit, string> = {
  'PKR/40kg': 'per 40 kg (maund)',
  'PKR/kg': 'per kg',
  'PKR/100kg': 'per 100 kg',
  'PKR/dozen': 'per dozen',
};
export const unitLabel = (unit: string): string => UNIT_LABEL[unit as MandiUnit] ?? unit;

/** Looks up names by id, falling back to the id itself (for example while the lists load). */
export function namesFrom(commodities: AdminCommodityDto[] | undefined, markets: AdminMarketDto[] | undefined) {
  return {
    commodity: (id: string) => commodities?.find((c) => c.id === id)?.name.en ?? id,
    market: (id: string) => markets?.find((m) => m.id === id)?.name.en ?? id,
  };
}

/** Mandis grouped by district (in district-list order), for <optgroup> menus. */
export function marketsByDistrict(markets: AdminMarketDto[]): Array<{ districtId: string; label: string; markets: AdminMarketDto[] }> {
  const groups: Array<{ districtId: string; label: string; markets: AdminMarketDto[] }> = [];
  const order = [...DISTRICTS.map((d) => d.id), ...markets.map((m) => m.districtId)];
  for (const districtId of new Set(order)) {
    const inDistrict = markets.filter((m) => m.districtId === districtId);
    if (inDistrict.length) groups.push({ districtId, label: districtLabel(districtId), markets: inDistrict });
  }
  return groups;
}
