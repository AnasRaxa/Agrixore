import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus, Search, ShieldCheck, ShoppingBasket, UserRound, WifiOff } from 'lucide-react';
import { AD_CATEGORIES, type AdCategory, type AdKind } from '@agrixore/shared';
import { buttonClass } from '../../components/Button';
import { Chip } from '../../components/Chip';
import { Notice } from '../../components/Notice';
import { useSettings } from '../../db/settings';
import { formatTime } from '../../lib/format';
import { AdCard } from './AdCard';
import { filterAds, kmToAd, sortNearest } from './ads';
import { DistrictSelect, inputClass, useOrigin } from './parts';
import { useAccount } from './useAccount';
import { useMarketAds } from './useAds';

export function MarketPage() {
  const { t } = useTranslation();
  const lang = useSettings((s) => s.language);
  const { account } = useAccount();
  const { ads, fetchedAt, loading, online, isError } = useMarketAds();
  const origin = useOrigin();
  const [category, setCategory] = useState<AdCategory | null>(null);
  const [kind, setKind] = useState<AdKind | null>(null);
  const [districtId, setDistrictId] = useState('');
  const [query, setQuery] = useState('');
  const shown = sortNearest(filterAds(ads, { category, kind, districtId: districtId || null, query }), origin);
  const filtered = !!(category || kind || districtId || query.trim());

  return (
    <section className="space-y-4 pt-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-canopy lg:text-3xl"><ShoppingBasket aria-hidden="true" className="size-7" />{t('market.title')}</h1>
          <p className="text-sm text-muted">{t('market.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to={account ? '/market/mine' : '/market/account'} className={buttonClass('soft')}><UserRound aria-hidden="true" className="size-5" />{account ? t('market.myAds') : t('market.signIn')}</Link>
          <Link to="/market/new" className={buttonClass('primary')}><Plus aria-hidden="true" className="size-5" />{t('market.post')}</Link>
        </div>
      </div>

      <div className="relative">
        <label htmlFor="market-search" className="sr-only">{t('market.search')}</label>
        <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-muted" />
        <input id="market-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('market.search')} className={`${inputClass} ps-10`} />
      </div>

      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label={t('market.categoryLabel')}>
        <Chip selected={category === null} onClick={() => setCategory(null)}>{t('market.allCategories')}</Chip>
        {AD_CATEGORIES.map((c) => <Chip key={c} selected={category === c} onClick={() => setCategory(c)}>{t(`market.category.${c}`)}</Chip>)}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex gap-2" role="group" aria-label={t('market.kindLabel')}>
          <Chip selected={kind === null} onClick={() => setKind(null)}>{t('market.allKinds')}</Chip>
          <Chip selected={kind === 'sale'} onClick={() => setKind('sale')}>{t('market.kind.sale')}</Chip>
          <Chip selected={kind === 'rent'} onClick={() => setKind('rent')}>{t('market.kind.rent')}</Chip>
        </div>
        <DistrictSelect id="market-district" value={districtId} onChange={setDistrictId} label={t('market.district')} emptyLabel={origin ? t('market.nearestFirst') : t('market.allDistricts')} className="min-w-48 flex-1 sm:max-w-xs" />
      </div>

      {!online && <Notice icon={<WifiOff aria-hidden="true" className="size-5" />}>{t('market.offline')}</Notice>}
      {online && isError && <Notice tone="warn">{t('market.loadError')}</Notice>}
      {fetchedAt && <p className="text-sm text-muted">{t('common.updated', { time: formatTime(fetchedAt, lang) })}</p>}

      {loading && <p role="status" className="py-6 text-center text-muted">{t('market.loading')}</p>}
      {!loading && shown.length === 0 && <p className="py-6 text-center text-muted">{filtered ? t('market.noMatch') : t('market.empty')}</p>}
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((ad) => <li key={ad.id} className="min-w-0"><AdCard ad={ad} km={kmToAd(ad, origin)} /></li>)}
      </ul>

      <p className="flex gap-2 text-sm text-muted"><ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{t('market.checkedNote')}</p>
    </section>
  );
}
