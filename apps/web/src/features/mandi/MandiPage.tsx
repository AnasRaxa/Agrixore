import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { MANUAL_SOURCE } from '@agrixore/shared';
import { Bell, MapPin, Trash2, TrendingUp } from 'lucide-react';
import { Button } from '../../components/Button';
import { Chip } from '../../components/Chip';
import { Notice } from '../../components/Notice';
import { useSettings } from '../../db/settings';
import { formatDate, formatNumber, formatTime } from '../../lib/format';
import { PLACES } from '../../lib/locations';
import { evaluateTargets, targetRepo } from './targets';
import { nearestFirst, unitKey } from './nearby';
import type { PriceRow } from './types';
import { usePrices } from './usePrices';

export function MandiPage() {
  const { t } = useTranslation();
  const lang = useSettings((s) => s.language);
  const place = useSettings((s) => s.place);
  const { rows, commodities, markets, fetchedAt, loading } = usePrices();
  const liveTargets = useLiveQuery(() => targetRepo.list(), []);
  const targets = useMemo(() => liveTargets ?? [], [liveTargets]);
  const myCrops = useSettings((s) => s.crops);
  const [picked, setPicked] = useState<string | null>(null);
  // Only crops that have a price get a chip (all crops while nothing is saved yet), the farmer's own crops first.
  const crops = useMemo(() => {
    const priced = new Set(rows.map((r) => r.commodityId));
    const list = rows.length > 0 ? commodities.filter((c) => priced.has(c.id)) : commodities;
    const mine = (id: string) => (myCrops.some((m) => m === id) ? 0 : 1);
    return [...list].sort((a, b) => mine(a.id) - mine(b.id));
  }, [rows, commodities, myCrops]);
  // The picked crop; else the first crop the farmer grows; else the first one (also when the admin has since hidden the picked crop).
  const has = (id: string | null | undefined): id is string => !!id && crops.some((c) => c.id === id);
  const commodity = has(picked) ? picked : (myCrops.find(has) ?? crops[0]?.id ?? '');
  const [district, setDistrict] = useState('all');
  const [alertFor, setAlertFor] = useState<string | null>(null);
  const [direction, setDirection] = useState<'above' | 'below'>('above');
  const [targetPrice, setTargetPrice] = useState('');

  const districtName = (id: string) => PLACES.find((p) => p.id === id)?.name[lang] ?? id;
  const commodityName = (id: string) => commodities.find((c) => c.id === id)?.name[lang] ?? t(`mandi.commodity.${id}`, { defaultValue: id });
  const marketName = (id: string | undefined) => (id ? markets.find((m) => m.id === id)?.name[lang] : undefined);
  // Nearest first, worked out on the phone from the farmer's saved location (no network needed).
  const districtIds = useMemo(
    () => nearestFirst(Array.from(new Set(rows.map((r) => r.districtId))), place, (id) => id, (id) => id),
    [rows, place],
  );
  const visible = nearestFirst(
    rows.filter((r) => r.commodityId === commodity && (district === 'all' || r.districtId === district)),
    place,
    (r) => r.districtId,
    (r) => marketName(r.marketId) ?? r.marketId ?? '',
  );
  const hits = useMemo(() => evaluateTargets(rows, targets), [rows, targets]);
  // A district can have more than one market, so the market (when known) keeps keys unique.
  const rowKey = (r: PriceRow) => `${r.commodityId}-${r.districtId}-${r.marketId ?? ''}`;

  async function saveAlert(row: PriceRow) {
    const value = Number(targetPrice);
    if (!Number.isFinite(value) || value <= 0) return;
    await targetRepo.add({ commodityId: row.commodityId, district: row.districtId, target: value, direction });
    setAlertFor(null);
    setTargetPrice('');
  }

  return (
    <section className="space-y-4 pt-2">
      <div>
        <h1 className="text-2xl font-bold text-canopy lg:text-3xl">{t('mandi.title')}</h1>
        <p className="text-sm text-muted">{t('mandi.unit')}</p>
        {place && rows.length > 1 && (
          <p className="mt-1 flex items-center gap-1 text-sm text-muted"><MapPin aria-hidden="true" className="size-4 shrink-0" />{t('mandi.nearestFirst')}</p>
        )}
      </div>

      {fetchedAt && rows.length > 0 && <p className="text-sm text-muted">{t('common.updated', { time: formatTime(fetchedAt, lang) })}</p>}

      {hits.map((h) => (
        <Notice key={h.target.id} icon={<Bell aria-hidden="true" className="size-5" />}>
          {t('mandi.targetHit', { commodity: commodityName(h.row.commodityId), district: districtName(h.row.districtId), price: formatNumber(h.row.modal, lang) })}
        </Notice>
      ))}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[18rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-10 lg:gap-y-8">
      <div className="min-w-0 space-y-4 lg:col-start-1 lg:row-start-1">
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0">
        {crops.map((c) => <Chip key={c.id} selected={commodity === c.id} onClick={() => setPicked(c.id)}>{c.name[lang]}</Chip>)}
      </div>

      <label className="block">
        <span className="sr-only">{t('mandi.district')}</span>
        <select className="min-h-12 w-full rounded-2xl border border-line bg-surface px-4 text-base" value={district} onChange={(e) => setDistrict(e.target.value)}>
          <option value="all">{t('mandi.allDistricts')}</option>
          {districtIds.map((id) => <option key={id} value={id}>{districtName(id)}</option>)}
        </select>
      </label>
      </div>

      <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
      {visible.length === 0 && (
        <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-muted">
          {rows.length > 0 ? t('mandi.empty') : loading ? t('mandi.loading') : t('mandi.noData')}
        </p>
      )}

      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {visible.map((r) => (
          <li key={rowKey(r)} className="min-w-0 rounded-2xl border border-line bg-surface p-4 lg:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="break-words font-semibold text-canopy">{marketName(r.marketId) ?? districtName(r.districtId)}</p>
                {marketName(r.marketId) && <p className="text-sm text-muted">{districtName(r.districtId)}</p>}
                {r.marketDate && <p className="text-sm text-muted">{t('mandi.marketDate', { date: formatDate(r.marketDate, lang) })}</p>}
                {r.source && r.source !== MANUAL_SOURCE && <p className="mt-1 text-xs text-muted">{t('mandi.source')} <bdi>{r.source}</bdi></p>}
              </div>
              <div className="shrink-0 text-end">
                <p className="text-2xl font-bold tabular-nums text-leaf">{formatNumber(r.modal, lang)}</p>
                <p className="text-xs text-muted">{t('mandi.modal')}</p>
                <p className="text-xs text-muted">{t(unitKey(r.unit))}</p>
              </div>
            </div>
            {r.min !== r.max && (
              <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-tint px-3 py-2 text-sm tabular-nums">
                <span>{t('mandi.min')} {formatNumber(r.min, lang)}</span>
                <TrendingUp aria-hidden="true" className="size-4 text-leaf" />
                <span>{t('mandi.max')} {formatNumber(r.max, lang)}</span>
              </div>
            )}

            {alertFor === rowKey(r) ? (
              <div className="mt-3 space-y-3">
                <div className="flex flex-wrap gap-2">
                  <Chip selected={direction === 'above'} onClick={() => setDirection('above')}>{t('mandi.alertAbove')}</Chip>
                  <Chip selected={direction === 'below'} onClick={() => setDirection('below')}>{t('mandi.alertBelow')}</Chip>
                </div>
                <label className="block">
                  <span className="mb-1 block text-sm text-muted">{t('mandi.targetPrice')}</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={targetPrice}
                    onChange={(e) => setTargetPrice(e.target.value)}
                    className="min-h-12 w-full rounded-2xl border border-line bg-surface px-4 text-base"
                  />
                </label>
                <div className="flex gap-3">
                  <Button variant="ghost" onClick={() => setAlertFor(null)}>{t('common.cancel')}</Button>
                  <Button className="flex-1" onClick={() => void saveAlert(r)}>{t('mandi.saveAlert')}</Button>
                </div>
                <p className="text-xs text-muted">{t('mandi.alertNote')}</p>
              </div>
            ) : (
              <Button variant="soft" className="mt-3 w-full" onClick={() => { setAlertFor(rowKey(r)); setTargetPrice(''); }}>
                <Bell aria-hidden="true" className="size-5" />
                {t('mandi.setAlert')}
              </Button>
            )}
          </li>
        ))}
      </ul>
      </div>

      <div className="min-w-0 lg:col-start-1 lg:row-start-2">
        <h2 className="mb-2 font-semibold">{t('mandi.yourAlerts')}</h2>
        {targets.length === 0 ? (
          <p className="text-muted">{t('mandi.noAlerts')}</p>
        ) : (
          <ul className="space-y-2">
            {targets.map((tg) => (
              <li key={tg.id} className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
                <span className="min-w-0">
                  {commodityName(tg.commodityId)}, {districtName(tg.district)}
                  <span className="block text-sm text-muted">
                    {tg.direction === 'above' ? t('mandi.alertAbove') : t('mandi.alertBelow')} {formatNumber(tg.target, lang)}
                  </span>
                </span>
                <button type="button" aria-label={t('common.delete')} onClick={() => void targetRepo.remove(tg.id)} className="grid size-12 place-items-center rounded-full text-clay">
                  <Trash2 aria-hidden="true" className="size-5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      </div>
    </section>
  );
}
