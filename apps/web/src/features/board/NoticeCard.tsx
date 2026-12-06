import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Bug, CalendarDays, ChevronRight, CloudRain, Droplets, ExternalLink, Landmark, MapPin, Share2, ShieldAlert, Sprout, TrendingUp, TriangleAlert, type LucideIcon } from 'lucide-react';
import { DISTRICTS, PROVINCES, type NoticeDto, type NoticeType } from '@agrixore/shared';
import { useSettings } from '../../db/settings';
import { formatDate } from '../../lib/format';
import { shareText } from '../../lib/share';

const ICON: Record<NoticeType, LucideIcon> = { weather: CloudRain, pest: Bug, water: Droplets, price: TrendingUp, scheme: Landmark, scam: ShieldAlert, advice: Sprout, event: CalendarDays };
const LINK_TO = { mandi: '/mandi', scan: '/scan', weather: '/weather' } as const;

export function NoticeCard({ notice, isNew, compact = false }: { notice: NoticeDto; isNew: boolean; compact?: boolean }) {
  const { t } = useTranslation();
  const lang = useSettings((s) => s.language);
  const Icon = ICON[notice.type];
  const areaNames = [
    ...notice.provinces.map((id) => PROVINCES.find((p) => p.id === id)?.name[lang] ?? id),
    ...notice.districtIds.map((id) => DISTRICTS.find((d) => d.id === id)?.name[lang] ?? id),
  ];
  const area = areaNames.length ? areaNames.join(lang === 'ur' ? '، ' : ', ') : t('board.allPakistan');
  const share = () => void shareText([notice.title[lang], notice.body[lang], t('board.source', { name: notice.sourceName }), notice.sourceUrl].filter(Boolean).join('\n\n'));

  return (
    <article className={`min-w-0 rounded-2xl border p-4 lg:p-5 ${notice.urgent ? 'border-clay/50 bg-clay-tint/40' : 'border-line bg-surface'}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className={`grid size-9 shrink-0 place-items-center rounded-full ${notice.urgent ? 'bg-clay text-white' : 'bg-tint text-leaf'}`}><Icon aria-hidden="true" className="size-5" /></span>
        <span className="font-semibold text-muted">{t(`board.type.${notice.type}`)}</span>
        {notice.urgent && <span className="inline-flex items-center gap-1 rounded-full bg-clay px-2.5 py-0.5 text-xs font-bold text-white"><TriangleAlert aria-hidden="true" className="size-3.5" />{t('board.urgent')}</span>}
        {isNew && <span className="rounded-full bg-leaf px-2.5 py-0.5 text-xs font-bold text-white">{t('board.new')}</span>}
      </div>
      <h3 className="mt-2 break-words text-lg font-bold text-canopy">{notice.title[lang]}</h3>
      <p className={`mt-1 whitespace-pre-line break-words ${compact ? 'line-clamp-3' : ''}`}>{notice.body[lang]}</p>
      <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
        <span className="inline-flex items-center gap-1"><MapPin aria-hidden="true" className="size-4" />{area}</span>
        <span>{t('board.until', { date: formatDate(notice.endsOn, lang) })}</span>
      </p>
      <p className="mt-1 text-sm text-muted">
        {t('board.source', { name: notice.sourceName })}
        {notice.sourceUrl && !compact && (
          <a href={notice.sourceUrl} target="_blank" rel="noopener noreferrer" className="ms-2 inline-flex min-h-12 items-center gap-1 font-semibold text-leaf underline">
            {t('board.sourceLink')}<ExternalLink aria-hidden="true" className="size-4" />
          </a>
        )}
      </p>
      {!compact && (
        <div className="mt-3 flex flex-wrap gap-2">
          {notice.link && (
            <Link to={LINK_TO[notice.link]} className="inline-flex min-h-12 items-center gap-1 rounded-2xl bg-leaf px-4 font-semibold text-white">
              {t(`board.open.${notice.link}`)}<ChevronRight aria-hidden="true" className="size-5 rtl:rotate-180" />
            </Link>
          )}
          <button type="button" onClick={share} className="inline-flex min-h-12 items-center gap-2 rounded-2xl border border-line bg-surface px-4 font-semibold text-canopy">
            <Share2 aria-hidden="true" className="size-5" />{t('board.share')}
          </button>
        </div>
      )}
    </article>
  );
}
