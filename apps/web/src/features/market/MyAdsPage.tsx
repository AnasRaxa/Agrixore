import { Link, Navigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, ChevronLeft, Pencil, Plus, RefreshCw, Trash2, UserRound, WifiOff } from 'lucide-react';
import type { MyAdDto } from '@agrixore/shared';
import { Button, buttonClass } from '../../components/Button';
import { Notice } from '../../components/Notice';
import { useSettings } from '../../db/settings';
import { cn } from '../../lib/cn';
import { isolate } from '../../lib/bidi';
import { formatTime } from '../../lib/format';
import { errorKey, sellerCall } from './api';
import { AdPhoto, adDate, usePriceText } from './parts';
import { useAccount } from './useAccount';
import { useMyAds, useRefreshMarket } from './useAds';

const STATUS_STYLE: Record<MyAdDto['status'], string> = {
  pending: 'bg-grain-tint text-grain',
  live: 'bg-tint text-canopy',
  rejected: 'bg-clay-tint text-clay',
  closed: 'bg-paper text-muted border border-line',
  expired: 'bg-paper text-muted border border-line',
};

function MyAd({ ad, online }: { ad: MyAdDto; online: boolean }) {
  const { t } = useTranslation();
  const lang = useSettings((s) => s.language);
  const price = usePriceText();
  const refresh = useRefreshMarket();
  const act = useMutation({
    mutationFn: (action: 'close' | 'renew' | 'delete') =>
      action === 'delete' ? sellerCall('DELETE', `/my/ads/${encodeURIComponent(ad.id)}`) : sellerCall('POST', `/my/ads/${encodeURIComponent(ad.id)}/${action}`),
    onSuccess: () => refresh(),
  });
  const canRenew = ad.status === 'expired' || (ad.status === 'closed' && ad.postedAt !== null);
  const canClose = ad.status === 'live' || ad.status === 'pending' || ad.status === 'expired';
  const status = ad.hiddenForReview && ad.status === 'live' ? 'hidden' : ad.status;

  return (
    <li className="rounded-2xl border border-line bg-surface p-3">
      <div className="flex gap-3">
        <AdPhoto id={ad.photoIds[0]} alt="" className="size-20 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <span className={cn('inline-block rounded-full px-2.5 py-0.5 text-xs font-bold', status === 'hidden' ? 'bg-clay-tint text-clay' : STATUS_STYLE[ad.status])}>{t(`market.status.${status}`)}</span>
          {ad.status === 'live' ? (
            <Link to={`/market/ad/${ad.id}`} dir="auto" className="mt-1 block break-words font-bold text-canopy underline-offset-2 hover:underline">{ad.title}</Link>
          ) : (
            <p dir="auto" className="mt-1 break-words font-bold text-canopy">{ad.title}</p>
          )}
          <p className="text-sm font-semibold">{price(ad)}</p>
          <p className="text-xs text-muted">{t(`market.statusHelp.${status}`, { date: ad.expiresAt ? adDate(ad.expiresAt, lang) : '' })}</p>
        </div>
      </div>
      {ad.status === 'rejected' && ad.rejectReason && <p className="mt-2 rounded-xl bg-clay-tint/50 p-2 text-sm">{t('market.rejectReason', { reason: isolate(ad.rejectReason) })}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {ad.status !== 'closed' && <Link to={`/market/edit/${ad.id}`} className={buttonClass('soft', 'px-4')}><Pencil aria-hidden="true" className="size-4" />{t('market.edit')}</Link>}
        {canRenew && <Button variant="soft" className="px-4" disabled={!online || act.isPending} onClick={() => act.mutate('renew')}><RefreshCw aria-hidden="true" className="size-4" />{t('market.renew')}</Button>}
        {canClose && <Button variant="soft" className="px-4" disabled={!online || act.isPending} onClick={() => act.mutate('close')}><CheckCircle2 aria-hidden="true" className="size-4" />{t('market.markSold')}</Button>}
        <Button variant="danger" className="px-4" disabled={!online || act.isPending} onClick={() => { if (window.confirm(t('market.deleteConfirm', { title: isolate(ad.title) }))) act.mutate('delete'); }}>
          <Trash2 aria-hidden="true" className="size-4" />{t('common.delete')}
        </Button>
      </div>
      {act.isError && <Notice tone="warn" className="mt-2">{t(errorKey(act.error))}</Notice>}
    </li>
  );
}

export function MyAdsPage() {
  const { t } = useTranslation();
  const lang = useSettings((s) => s.language);
  const location = useLocation();
  const { ready, account } = useAccount();
  const { ads, fetchedAt, loading, online, isError } = useMyAds();
  const sent = (location.state as { sent?: boolean } | null)?.sent === true;
  if (!ready) return <p role="status" className="py-10 text-center text-muted">{t('common.loading')}</p>;
  if (!account) return <Navigate to="/market/account?next=%2Fmarket%2Fmine" replace />;

  return (
    <section className="mx-auto max-w-2xl space-y-4 pt-2">
      <Link to="/market" className="inline-flex min-h-12 items-center gap-1 font-semibold text-leaf"><ChevronLeft aria-hidden="true" className="size-5 rtl:rotate-180" />{t('market.back')}</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-canopy">{t('market.myAds')}</h1>
        <div className="flex gap-2">
          <Link to="/market/account" className={buttonClass('soft')}><UserRound aria-hidden="true" className="size-5" />{t('market.account.title')}</Link>
          <Link to="/market/new" className={buttonClass('primary')}><Plus aria-hidden="true" className="size-5" />{t('market.post')}</Link>
        </div>
      </div>
      {sent && <Notice>{t('market.sent')}</Notice>}
      {!online && <Notice icon={<WifiOff aria-hidden="true" className="size-5" />}>{t('market.myOffline')}</Notice>}
      {online && isError && <Notice tone="warn">{t('market.loadError')}</Notice>}
      {fetchedAt && <p className="text-sm text-muted">{t('common.updated', { time: formatTime(fetchedAt, lang) })}</p>}
      {loading && <p role="status" className="py-6 text-center text-muted">{t('market.loading')}</p>}
      {!loading && ads.length === 0 && <p className="py-6 text-center text-muted">{t('market.noAdsYet')}</p>}
      <ul className="space-y-3">{ads.map((ad) => <MyAd key={ad.id} ad={ad} online={online} />)}</ul>
    </section>
  );
}
