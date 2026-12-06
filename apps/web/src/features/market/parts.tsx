import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ImageOff } from 'lucide-react';
import { DISTRICTS, type AdDto, type Lang } from '@agrixore/shared';
import { useSettings } from '../../db/settings';
import { cn } from '../../lib/cn';
import { formatDate, formatNumber, todayInKarachi } from '../../lib/format';
import { photoUrl } from './api';
import type { Origin } from './ads';

export const districtName = (id: string, lang: Lang): string => DISTRICTS.find((d) => d.id === id)?.name[lang] ?? id;
/** An ISO time as a date in Pakistan, for example 6 Dec 2026. */
export const adDate = (iso: string, lang: Lang): string => formatDate(todayInKarachi(new Date(iso)), lang);

/** "Rs 5,000 per day" in the farmer's language. */
export function usePriceText() {
  const { t } = useTranslation();
  const lang = useSettings((s) => s.language);
  return (ad: Pick<AdDto, 'price' | 'priceUnit'>) => t('market.price', { amount: formatNumber(ad.price, lang), unit: t(`market.unit.${ad.priceUnit}`) });
}

/** Where distances are measured from: the farmer's saved place (district or GPS). Stays on the phone. */
export function useOrigin(): Origin | null {
  const place = useSettings((s) => s.place);
  return place ? { lat: place.lat, lon: place.lon } : null;
}

/** An ad photo, with a calm placeholder when it cannot load (for example offline before it was ever seen). */
export function AdPhoto({ id, alt, className }: { id: string | undefined; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!id || failed) {
    return <div className={cn('grid place-items-center bg-tint text-muted', className)}><ImageOff aria-hidden="true" className="size-8" /></div>;
  }
  return <img src={photoUrl(id)} alt={alt} loading="lazy" decoding="async" onError={() => setFailed(true)} className={cn('bg-tint object-cover', className)} />;
}

export function DistrictSelect({ id, value, onChange, label, emptyLabel, className }: { id: string; value: string; onChange: (v: string) => void; label: string; emptyLabel?: string; className?: string }) {
  const lang = useSettings((s) => s.language);
  const sorted = [...DISTRICTS].sort((a, b) => a.name[lang].localeCompare(b.name[lang], lang));
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block font-semibold">{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="min-h-12 w-full rounded-2xl border border-line bg-surface px-3">
        {emptyLabel !== undefined && <option value="">{emptyLabel}</option>}
        {sorted.map((d) => <option key={d.id} value={d.id}>{d.name[lang]}</option>)}
      </select>
    </div>
  );
}

export const inputClass = 'min-h-12 w-full rounded-2xl border border-line bg-surface px-3 py-2';
