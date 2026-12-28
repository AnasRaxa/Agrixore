import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { PenLine, ShieldCheck, UsersRound, WifiOff } from 'lucide-react';
import { POST_TOPICS } from '@agrixore/shared';
import { buttonClass } from '../../components/Button';
import { Chip } from '../../components/Chip';
import { Notice } from '../../components/Notice';
import { useSettings } from '../../db/settings';
import { formatTime } from '../../lib/format';
import { useAccount } from '../market';
import { PostCard } from './parts';
import { filterPosts, type FeedFilter } from './posts';
import { useFeed } from './usePosts';

/** Kisan Community: farmers share photos and news from their fields, ask questions and answer each other. */
export function CommunityPage() {
  const { t } = useTranslation();
  const lang = useSettings((s) => s.language);
  const { account } = useAccount();
  const { posts, fetchedAt, loading, online, isError } = useFeed();
  const [filter, setFilter] = useState<FeedFilter>('all');
  const shown = filterPosts(posts, filter, account?.id ?? null);

  return (
    <section className="space-y-4 pt-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-canopy lg:text-3xl"><UsersRound aria-hidden="true" className="size-7" />{t('community.title')}</h1>
          <p className="text-sm text-muted">{t('community.subtitle')}</p>
        </div>
        <Link to="/community/new" className={buttonClass('primary')}><PenLine aria-hidden="true" className="size-5" />{t('community.share')}</Link>
      </div>

      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label={t('community.topicLabel')}>
        <Chip selected={filter === 'all'} onClick={() => setFilter('all')}>{t('community.all')}</Chip>
        {account && <Chip selected={filter === 'mine'} onClick={() => setFilter('mine')}>{t('community.mine')}</Chip>}
        {POST_TOPICS.map((topic) => <Chip key={topic} selected={filter === topic} onClick={() => setFilter(topic)}>{t(`community.topic.${topic}`)}</Chip>)}
      </div>

      {!online && <Notice icon={<WifiOff aria-hidden="true" className="size-5" />}>{t('community.offline')}</Notice>}
      {online && isError && <Notice tone="warn">{t('community.loadError')}</Notice>}
      {fetchedAt && <p className="text-sm text-muted">{t('common.updated', { time: formatTime(fetchedAt, lang) })}</p>}

      {loading && <p role="status" className="py-6 text-center text-muted">{t('community.loading')}</p>}
      {!loading && shown.length === 0 && (
        <div className="space-y-3 rounded-2xl border border-dashed border-line p-6 text-center">
          <p className="text-muted">{filter === 'all' ? t('community.empty') : t('community.noMatch')}</p>
          {filter === 'all' && <Link to="/community/new" className={buttonClass('soft')}><PenLine aria-hidden="true" className="size-5" />{t('community.shareFirst')}</Link>}
        </div>
      )}
      <ul className="mx-auto max-w-2xl space-y-3">
        {shown.map((p) => <li key={p.id}><PostCard post={p} /></li>)}
      </ul>

      <p className="mx-auto flex max-w-2xl gap-2 text-sm text-muted"><ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{t('community.adviceNote')}</p>
    </section>
  );
}
