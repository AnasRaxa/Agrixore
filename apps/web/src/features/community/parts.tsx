import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Bug, CircleHelp, CloudSun, Heart, Lightbulb, MessageCircle, Sprout, Wheat, type LucideIcon } from 'lucide-react';
import type { PostDto, PostTopic } from '@agrixore/shared';
import { useSettings } from '../../db/settings';
import { isolate } from '../../lib/bidi';
import { formatNumber, formatTime } from '../../lib/format';
import { AdPhoto, districtName } from '../market';

export const TOPIC_ICONS: Record<PostTopic, LucideIcon> = { field: Sprout, pest: Bug, weather: CloudSun, harvest: Wheat, question: CircleHelp, tip: Lightbulb };

/** First letter of the farmer's name in a calm circle (no profile photos are collected). */
export function Avatar({ name, className = 'size-10' }: { name: string; className?: string }) {
  return <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-full bg-tint font-bold text-canopy ${className}`}>{Array.from(name.trim())[0]?.toUpperCase() ?? '?'}</span>;
}

/** Topic and crop of a post. */
export function PostTags({ post }: { post: Pick<PostDto, 'topic' | 'cropId'> }) {
  const { t } = useTranslation();
  const Icon = TOPIC_ICONS[post.topic];
  return (
    <p className="flex flex-wrap gap-2 text-sm font-semibold">
      <span className="inline-flex items-center gap-1 rounded-full bg-tint px-3 py-1 text-canopy"><Icon aria-hidden="true" className="size-4" />{t(`community.topic.${post.topic}`)}</span>
      {post.cropId && <span className="rounded-full border border-line px-3 py-1 text-muted">{t(`crops.${post.cropId}`, { defaultValue: post.cropId })}</span>}
    </p>
  );
}

/** Who wrote it, where and when. */
export function Byline({ post }: { post: Pick<PostDto, 'authorName' | 'districtId' | 'createdAt'> }) {
  const lang = useSettings((s) => s.language);
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar name={post.authorName} />
      <div className="min-w-0">
        <p className="truncate font-semibold text-canopy">{isolate(post.authorName)}</p>
        <p className="text-sm text-muted">{districtName(post.districtId, lang)} · {formatTime(Date.parse(post.createdAt), lang)}</p>
      </div>
    </div>
  );
}

/** A post in the feed. The whole card opens the post. */
export function PostCard({ post }: { post: PostDto }) {
  const { t } = useTranslation();
  const lang = useSettings((s) => s.language);
  const more = post.photoIds.length - 1;
  return (
    <Link to={`/community/post/${post.id}`} className="block space-y-3 rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-leaf">
      <Byline post={post} />
      <PostTags post={post} />
      <p dir="auto" className="line-clamp-4 whitespace-pre-line break-words">{post.text}</p>
      {post.photoIds.length > 0 && (
        <div className="relative">
          <AdPhoto id={post.photoIds[0]} alt={t('community.photoN', { n: 1 })} className="aspect-[4/3] w-full rounded-xl" />
          {more > 0 && <span className="absolute bottom-2 end-2 rounded-full bg-canopy/85 px-3 py-1 text-sm font-semibold text-white">+{formatNumber(more, lang)}</span>}
        </div>
      )}
      <p className="flex gap-5 text-sm font-semibold text-muted">
        <span className="inline-flex items-center gap-1.5"><Heart aria-hidden="true" className="size-4" /><span className="sr-only">{t('community.likesLabel')}</span>{formatNumber(post.likes, lang)}</span>
        <span className="inline-flex items-center gap-1.5"><MessageCircle aria-hidden="true" className="size-4" /><span className="sr-only">{t('community.commentsLabel')}</span>{formatNumber(post.comments, lang)}</span>
      </p>
    </Link>
  );
}
