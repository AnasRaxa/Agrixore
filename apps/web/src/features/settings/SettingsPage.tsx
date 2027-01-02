import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CROPS, type CropId, type Lang } from '@agrixore/shared';
import { Button } from '../../components/Button';
import { Chip } from '../../components/Chip';
import { Notice } from '../../components/Notice';
import { PlacePicker } from '../../components/PlacePicker';
import { db } from '../../db/db';
import { scanRepo } from '../../db/scans';
import { useSettings, type Settings } from '../../db/settings';
import { ltr } from '../../lib/bidi';
import { formatBytes } from '../../lib/format';
import { readStorageUsage, type StorageUsage } from '../../lib/storage';
import { readManifest } from '../../ml/classifier';
import { LICENSES, MODEL_DATASETS, contentInfo } from './about';

const APP_VERSION = '0.1.0';

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="font-semibold text-canopy">{title}</h2>
      {children}
    </section>
  );
}

/** undefined while loading, null when the browser gives no estimate. */
function useStorageUsage() {
  const [usage, setUsage] = useState<StorageUsage | null | undefined>(undefined);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    void readStorageUsage().then((u) => { if (active) setUsage(u); });
    return () => { active = false; };
  }, [version]);
  return { usage, refresh: () => setVersion((v) => v + 1) };
}

function StorageSummary({ usage }: { usage: StorageUsage | null | undefined }) {
  const { t, i18n } = useTranslation();
  if (usage === undefined) return <p className="text-muted">{t('common.loading')}</p>;
  if (usage === null) return <p className="text-muted">{t('settings.storage.unavailable')}</p>;
  const lang: Lang = i18n.language === 'ur' ? 'ur' : 'en';
  const size = (bytes: number) => {
    const { amount, unit } = formatBytes(bytes, lang);
    return `${amount} ${t(`settings.storage.unit.${unit}`)}`;
  };
  return (
    <div className="space-y-2 text-[0.95rem]">
      <p>
        {usage.quotaBytes
          ? t('settings.storage.usedOfQuota', { used: size(usage.usedBytes), quota: size(usage.quotaBytes) })
          : t('settings.storage.used', { used: size(usage.usedBytes) })}
      </p>
      {usage.persisted === true && <p className="text-muted">{t('settings.storage.protected')}</p>}
      {usage.persisted === false && <Notice>{t('settings.storage.notProtected')}</Notice>}
    </div>
  );
}

export function SettingsPage() {
  const { t } = useTranslation();
  const s = useSettings();
  const [model, setModel] = useState<{ version: string; experimental: boolean } | null | undefined>(undefined);
  const content = contentInfo();

  useEffect(() => {
    let active = true;
    void readManifest().then((m) => { if (active) setModel(m ? { version: m.version, experimental: !!m.experimental } : null); });
    return () => { active = false; };
  }, []);

  const { usage: storage, refresh: refreshStorage } = useStorageUsage();

  const toggleCrop = (c: CropId) => void s.update({ crops: s.crops.includes(c) ? s.crops.filter((x) => x !== c) : [...s.crops, c] });

  async function clearHistory() {
    if (!window.confirm(t('settings.confirmClearHistory'))) return;
    await scanRepo.clear();
    refreshStorage();
  }

  async function clearAll() {
    if (!window.confirm(t('settings.confirmClearAll'))) return;
    await Promise.all([db.scans.clear(), db.weatherCache.clear(), db.priceCache.clear(), db.priceTargets.clear(), db.noticeCache.clear(), db.account.clear(), db.marketCache.clear(), db.communityCache.clear(), db.fields.clear()]);
    refreshStorage();
  }

  return (
    <div className="pt-2 lg:pt-0">
      <h1 className="mb-6 text-2xl font-bold text-canopy lg:text-3xl">{t('settings.title')}</h1>
      <div className="grid gap-7 lg:grid-cols-2 lg:gap-x-12 lg:gap-y-10">

      <Group title={t('settings.language')}>
        <div className="flex gap-2">
          {([['ur', 'اردو'], ['en', 'English']] as Array<[Lang, string]>).map(([code, label]) => (
            <Chip key={code} lang={code} selected={s.language === code} onClick={() => void s.update({ language: code })}>{label}</Chip>
          ))}
        </div>
      </Group>

      <Group title={t('settings.crops')}>
        <div className="flex flex-wrap gap-2">
          {CROPS.map((c) => <Chip key={c} selected={s.crops.includes(c)} onClick={() => toggleCrop(c)}>{t(`crops.${c}`)}</Chip>)}
        </div>
      </Group>

      <Group title={t('settings.location')}>
        <PlacePicker value={s.place} onChange={(place) => void s.update({ place })} />
      </Group>

      <Group title={t('settings.textSize')}>
        <div className="flex flex-wrap gap-2">
          {(['normal', 'large', 'xl'] as Array<Settings['textSize']>).map((size) => (
            <Chip key={size} selected={s.textSize === size} onClick={() => void s.update({ textSize: size })}>{t(`settings.size.${size}`)}</Chip>
          ))}
        </div>
      </Group>

      <Group title={t('settings.theme')}>
        <div className="flex flex-wrap gap-2">
          {(['light', 'sunlight'] as Array<Settings['theme']>).map((theme) => (
            <Chip key={theme} selected={s.theme === theme} onClick={() => void s.update({ theme })}>{t(`settings.themeOption.${theme}`)}</Chip>
          ))}
        </div>
      </Group>

      <Group title={t('settings.data')}>
        <StorageSummary usage={storage} />
        <div className="grid gap-3">
          <Button variant="soft" onClick={() => void clearHistory()}>{t('settings.clearHistory')}</Button>
          <Button variant="danger" onClick={() => void clearAll()}>{t('settings.clearAll')}</Button>
        </div>
      </Group>

      <Group title={t('settings.about')}>
        <div className="space-y-1 text-[0.95rem]">
          <p>{t('app.name')} · {t('settings.version', { version: ltr(APP_VERSION) })}</p>
          <p>{t('settings.model')}: {model === undefined ? t('common.loading') : model ? t(model.experimental && !/experimental/i.test(model.version) ? 'settings.modelExperimental' : 'settings.modelInstalled', { version: ltr(model.version) }) : t('settings.modelDemo')}</p>
          <p>{t('settings.contentVersion', { version: content.version, reviewed: content.reviewed, total: content.total })}</p>
        </div>
        <details className="rounded-2xl border border-line bg-surface">
          <summary className="flex min-h-12 cursor-pointer items-center px-4 font-medium">{t('settings.sources')}</summary>
          <div className="space-y-3 px-4 pb-4 text-[0.95rem]">
            <p>{t('settings.weatherCredit')}</p>
            <p>{t('settings.pricesCredit')}</p>
            <div>
              <p>{t('settings.modelDataCredit')}</p>
              <ul className="mt-1 list-disc space-y-1 ps-5 text-muted">{MODEL_DATASETS.map((d) => <li key={d}><bdi>{d}</bdi></li>)}</ul>
            </div>
          </div>
        </details>
        <details className="rounded-2xl border border-line bg-surface">
          <summary className="flex min-h-12 cursor-pointer items-center px-4 font-medium">{t('settings.licenses')}</summary>
          <div className="space-y-2 px-4 pb-4 text-[0.95rem]">
            <p className="text-muted">{t('settings.licensesIntro')}</p>
            <ul className="space-y-1">
              {LICENSES.map((l) => (
                <li key={l.name} className="flex justify-between gap-3"><bdi>{l.name}</bdi><bdi className="shrink-0 text-muted">{l.license}</bdi></li>
              ))}
            </ul>
          </div>
        </details>
        <Notice>{t('settings.disclaimer')}</Notice>
      </Group>
      </div>
    </div>
  );
}
