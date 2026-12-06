import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Megaphone } from 'lucide-react';
import { NoticeCard } from './NoticeCard';
import { useNotices } from './useNotices';

/** The top Kisan Board notices for the farmer's area, on the Home screen. Always shown, so farmers can find the board even before any notice is posted. */
export function HomeBoard() {
  const { t } = useTranslation();
  const { notices, newCount, isNew, loading } = useNotices();
  return (
    <section aria-labelledby="home-board">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id="home-board" className="flex items-center gap-2 font-semibold">
          <Megaphone aria-hidden="true" className="size-5 text-leaf rtl:-scale-x-100" />{t('board.title')}
          {newCount > 0 && <span className="rounded-full bg-leaf px-2.5 py-0.5 text-xs font-bold text-white">{t('board.newCount', { count: newCount })}</span>}
        </h2>
        <Link to="/board" className="inline-flex min-h-12 items-center gap-1 text-sm font-semibold text-leaf">
          {t('board.seeAll')}<ChevronRight aria-hidden="true" className="size-4 rtl:rotate-180" />
        </Link>
      </div>
      {!loading && notices.length === 0 && (
        <Link to="/board" className="block rounded-2xl border border-line bg-surface p-4 text-muted transition-colors hover:border-leaf">{t('board.empty')}</Link>
      )}
      <ul className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {notices.slice(0, 3).map((n) => (
          <li key={n.id} className="min-w-0">
            <Link to="/board" className="block rounded-2xl transition-shadow hover:shadow-sm"><NoticeCard notice={n} isNew={isNew(n)} compact /></Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
