import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Info, Megaphone, WifiOff } from 'lucide-react';
import { Chip } from '../../components/Chip';
import { Notice } from '../../components/Notice';
import { noticeRepo } from '../../db/notices';
import { useSettings } from '../../db/settings';
import { formatTime } from '../../lib/format';
import { NoticeCard } from './NoticeCard';
import { useNotices } from './useNotices';

export function BoardPage() {
  const { t } = useTranslation();
  const lang = useSettings((s) => s.language);
  const [all, setAll] = useState(false);
  const { notices, isNew, fetchedAt, loading, online, isError, hasArea } = useNotices(all);
  // Badges stay visible while the farmer reads; the next visit no longer counts these as new.
  const [firstSeen] = useState(() => new Set<string>());
  const newest = notices.reduce((max, n) => (n.publishedAt > max ? n.publishedAt : max), '');
  useEffect(() => {
    for (const n of notices) if (isNew(n)) firstSeen.add(n.id);
    if (newest) void noticeRepo.markSeen(newest);
  }, [newest, notices, isNew, firstSeen]);

  return (
    <section className="space-y-4 pt-2">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-canopy lg:text-3xl"><Megaphone aria-hidden="true" className="size-7 rtl:-scale-x-100" />{t('board.title')}</h1>
        <p className="text-sm text-muted">{hasArea ? t('board.subtitle') : t('board.subtitleNoArea')}</p>
      </div>

      <div className="flex gap-2" role="group" aria-label={t('board.title')}>
        <Chip selected={!all} onClick={() => setAll(false)}>{t('board.myArea')}</Chip>
        <Chip selected={all} onClick={() => setAll(true)}>{t('board.all')}</Chip>
      </div>

      {!online && <Notice icon={<WifiOff aria-hidden="true" className="size-5" />}>{t('board.offline')}</Notice>}
      {online && isError && <Notice tone="warn">{t('board.error')}</Notice>}
      {fetchedAt && <p className="text-sm text-muted">{t('common.updated', { time: formatTime(fetchedAt, lang) })}</p>}

      {loading && <p role="status" className="py-6 text-center text-muted">{t('board.loading')}</p>}
      {!loading && notices.length === 0 && <p className="py-6 text-center text-muted">{all ? t('board.emptyAll') : t('board.empty')}</p>}

      <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {notices.map((n) => <li key={n.id} className="min-w-0"><NoticeCard notice={n} isNew={firstSeen.has(n.id) || isNew(n)} /></li>)}
      </ul>

      <p className="flex gap-2 text-sm text-muted"><Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{t('board.disclaimer')}</p>
    </section>
  );
}
