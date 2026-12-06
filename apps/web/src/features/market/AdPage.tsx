import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation } from '@tanstack/react-query';
import { ChevronLeft, Flag, MapPin, MessageCircle, Phone, Share2, ShieldAlert } from 'lucide-react';
import { REPORT_REASONS, formatPakPhone, whatsappUrl, type AdContactDto, type AdDto, type ReportReason } from '@agrixore/shared';
import { Button, buttonClass } from '../../components/Button';
import { Notice } from '../../components/Notice';
import { marketCacheRepo } from '../../db/market';
import { useSettings } from '../../db/settings';
import { formatNumber } from '../../lib/format';
import { useOnline } from '../../lib/online';
import { isolate } from '../../lib/bidi';
import { shareText } from '../../lib/share';
import { errorKey, marketCall, sellerCall } from './api';
import { kmToAd } from './ads';
import { AdPhoto, adDate, districtName, inputClass, useOrigin, usePriceText } from './parts';
import { useAccount } from './useAccount';
import { useAd, useMyAds } from './useAds';

function Contact({ ad }: { ad: AdDto }) {
  const { t } = useTranslation();
  const online = useOnline();
  const [contact, setContact] = useState<AdContactDto | null>(null);
  const show = useMutation({
    mutationFn: async () => {
      // A number opened before still works offline.
      const saved = await marketCacheRepo.contact(ad.id);
      if (saved && !online) return saved;
      const fresh = await marketCall<AdContactDto>('GET', `/ads/${encodeURIComponent(ad.id)}/contact`);
      await marketCacheRepo.putContact(ad.id, fresh);
      return fresh;
    },
    onSuccess: setContact,
  });
  const hello = t('market.whatsappHello', { title: ad.title });

  if (!contact) {
    return (
      <div className="space-y-2">
        <Button className="w-full sm:w-auto" onClick={() => show.mutate()} disabled={show.isPending}><Phone aria-hidden="true" className="size-5" />{show.isPending ? t('common.loading') : t('market.showNumber')}</Button>
        {show.isError && <Notice tone="warn">{t(online ? errorKey(show.error) : 'market.contactOffline')}</Notice>}
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-xl font-bold tabular-nums text-canopy" dir="ltr">{formatPakPhone(contact.phone)}</p>
      <div className="flex flex-wrap gap-2">
        <a href={`tel:${contact.phone}`} className={buttonClass('primary')}><Phone aria-hidden="true" className="size-5" />{t('market.call')}</a>
        {contact.whatsapp && (
          <a href={`${whatsappUrl(contact.phone)}?text=${encodeURIComponent(hello)}`} target="_blank" rel="noopener noreferrer" className={buttonClass('soft')}>
            <MessageCircle aria-hidden="true" className="size-5" />{t('market.whatsapp')}
          </a>
        )}
      </div>
    </div>
  );
}

function Report({ ad }: { ad: AdDto }) {
  const { t } = useTranslation();
  const { account } = useAccount();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const send = useMutation({ mutationFn: () => sellerCall('POST', `/ads/${encodeURIComponent(ad.id)}/report`, { reason, note: note.trim() || undefined }) });

  if (send.isSuccess) return <Notice>{t('market.report.thanks')}</Notice>;
  if (!open) {
    return <Button variant="ghost" onClick={() => setOpen(true)}><Flag aria-hidden="true" className="size-5" />{t('market.report.open')}</Button>;
  }
  if (!account) {
    return <Notice tone="warn">{t('market.report.signIn')} <Link to={`/market/account?next=${encodeURIComponent(`/market/ad/${ad.id}`)}`} className="font-semibold underline">{t('market.signIn')}</Link></Notice>;
  }
  return (
    <form
      className="space-y-3 rounded-2xl border border-line bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (reason) send.mutate();
      }}
    >
      <fieldset>
        <legend className="mb-2 font-semibold">{t('market.report.why')}</legend>
        <div className="space-y-1">
          {REPORT_REASONS.map((r) => (
            <label key={r} className="flex min-h-12 items-center gap-3 rounded-xl px-2 hover:bg-tint">
              <input type="radio" name="report-reason" checked={reason === r} onChange={() => setReason(r)} className="size-5 accent-leaf" />{t(`market.report.reasons.${r}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor="report-note" className="mb-1 block font-semibold">{t('market.report.note')}</label>
        <textarea id="report-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} className={inputClass} />
      </div>
      {send.isError && <Notice tone="warn">{t(errorKey(send.error))}</Notice>}
      <div className="flex gap-2">
        <Button type="submit" variant="danger" disabled={!reason || send.isPending}>{t('market.report.send')}</Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>{t('common.cancel')}</Button>
      </div>
    </form>
  );
}

export function AdPage() {
  const { t } = useTranslation();
  const lang = useSettings((s) => s.language);
  const { id = '' } = useParams();
  const { ad, loading, online } = useAd(id);
  const mine = useMyAds().ads.some((a) => a.id === id);
  const origin = useOrigin();
  const price = usePriceText();
  const [photo, setPhoto] = useState(0);

  const back = <Link to="/market" className="inline-flex min-h-12 items-center gap-1 font-semibold text-leaf"><ChevronLeft aria-hidden="true" className="size-5 rtl:rotate-180" />{t('market.back')}</Link>;
  if (loading) return <section className="pt-2">{back}<p role="status" className="py-10 text-center text-muted">{t('market.loading')}</p></section>;
  if (!ad) return <section className="space-y-4 pt-2">{back}<Notice tone="warn">{t(online ? 'market.errors.notFound' : 'market.adOffline')}</Notice></section>;

  const km = kmToAd(ad, origin);
  const share = () => void shareText([ad.title, price(ad), `${window.location.origin}/market/ad/${ad.id}`].join('\n'));

  return (
    <section className="space-y-4 pt-2">
      {back}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-2">
          <AdPhoto id={ad.photoIds[photo]} alt={ad.title} className="aspect-[4/3] w-full rounded-2xl" />
          {ad.photoIds.length > 1 && (
            <div className="flex gap-2">
              {ad.photoIds.map((p, i) => (
                <button key={p} type="button" onClick={() => setPhoto(i)} aria-label={t('market.photoN', { n: i + 1 })} aria-pressed={photo === i} className={`overflow-hidden rounded-xl border-2 ${photo === i ? 'border-leaf' : 'border-transparent'}`}>
                  <AdPhoto id={p} alt="" className="size-16" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="min-w-0 space-y-4">
          <div>
            <p className="text-sm font-semibold text-muted">{t(`market.category.${ad.category}`)} · {t(`market.kind.${ad.kind}`)}</p>
            <h1 dir="auto" className="break-words text-2xl font-bold text-canopy">{ad.title}</h1>
            <p className="mt-1 text-xl font-bold">{price(ad)}</p>
            {ad.negotiable && <p className="text-sm font-semibold text-leaf">{t('market.negotiable')}</p>}
          </div>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
            <span className="inline-flex items-center gap-1"><MapPin aria-hidden="true" className="size-4" />{districtName(ad.districtId, lang)}{ad.place ? `${lang === 'ur' ? '، ' : ', '}${isolate(ad.place)}` : ''}</span>
            {km !== null && km > 0 && <span>{t('market.away', { km: formatNumber(km, lang) })}</span>}
          </p>
          {ad.description && <p dir="auto" className="whitespace-pre-line break-words">{ad.description}</p>}
          <p className="text-sm text-muted">{t('market.seller', { name: isolate(ad.sellerName) })} · {t('market.posted', { date: adDate(ad.postedAt, lang) })}</p>

          {mine ? (
            <Notice>{t('market.yourAd')} <Link to="/market/mine" className="font-semibold underline">{t('market.myAds')}</Link></Notice>
          ) : (
            <div className="space-y-3 rounded-2xl border border-line bg-surface p-4">
              <Contact ad={ad} />
            </div>
          )}
          <Notice tone="warn" icon={<ShieldAlert aria-hidden="true" className="size-5" />} title={t('market.safety.title')}>
            <ul className="list-disc space-y-0.5 ps-5">
              <li>{t('market.safety.see')}</li>
              <li>{t('market.safety.advance')}</li>
              <li>{t('market.safety.check')}</li>
            </ul>
          </Notice>
          <div className="flex flex-wrap gap-2">
            <Button variant="soft" onClick={share}><Share2 aria-hidden="true" className="size-5" />{t('market.share')}</Button>
            {!mine && <Report ad={ad} />}
          </div>
        </div>
      </div>
    </section>
  );
}
