import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { MapPin } from 'lucide-react';
import type { AdDto } from '@agrixore/shared';
import { useSettings } from '../../db/settings';
import { formatNumber } from '../../lib/format';
import { AdPhoto, adDate, districtName, usePriceText } from './parts';

export function AdCard({ ad, km }: { ad: AdDto; km: number | null }) {
  const { t } = useTranslation();
  const lang = useSettings((s) => s.language);
  const price = usePriceText();
  return (
    <Link to={`/market/ad/${ad.id}`} className="flex h-full min-w-0 gap-3 rounded-2xl border border-line bg-surface p-3 transition-colors hover:border-leaf sm:flex-col">
      <AdPhoto id={ad.photoIds[0]} alt="" className="size-28 shrink-0 rounded-xl sm:aspect-[4/3] sm:size-auto sm:w-full" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-muted">{t(`market.category.${ad.category}`)} · {t(`market.kind.${ad.kind}`)}</p>
        <h3 dir="auto" className="line-clamp-2 break-words font-bold text-canopy">{ad.title}</h3>
        <p className="mt-0.5 font-semibold">{price(ad)}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted">
          <span className="inline-flex items-center gap-1"><MapPin aria-hidden="true" className="size-4" />{districtName(ad.districtId, lang)}</span>
          {km !== null && km > 0 && <span>{t('market.away', { km: formatNumber(km, lang) })}</span>}
        </p>
        <p className="text-xs text-muted">{adDate(ad.postedAt, lang)}</p>
      </div>
    </Link>
  );
}
