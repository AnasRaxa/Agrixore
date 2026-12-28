import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation } from '@tanstack/react-query';
import { ChevronLeft, Flag, Heart, Send, Share2, Trash2, WifiOff } from 'lucide-react';
import { COMMUNITY_LIMITS, POST_REPORT_REASONS, type CommentDto, type PostDetailDto, type PostReportReason } from '@agrixore/shared';
import { Button } from '../../components/Button';
import { Notice } from '../../components/Notice';
import { useSettings } from '../../db/settings';
import { isolate } from '../../lib/bidi';
import { formatNumber, formatTime } from '../../lib/format';
import { cn } from '../../lib/cn';
import { shareText } from '../../lib/share';
import { AdPhoto, inputClass, useAccount } from '../market';
import { Avatar, Byline, PostTags } from './parts';
import { addComment, communityErrorKey, deleteComment, deletePost, likePost, reportPost, usePost, useRefreshCommunity } from './usePosts';

function SignInHint({ textKey }: { textKey: string }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  return <Notice>{t(textKey)} <Link to={`/market/account?next=${encodeURIComponent(pathname)}`} className="font-semibold underline">{t('market.signIn')}</Link></Notice>;
}

function LikeButton({ post }: { post: PostDetailDto | null; }) {
  const { t } = useTranslation();
  const lang = useSettings((s) => s.language);
  const { account } = useAccount();
  const [ask, setAsk] = useState(false);
  const like = useMutation({ mutationFn: (liked: boolean) => likePost(post?.id ?? '', liked) });
  if (!post) return null;
  const liked = post.likedByMe;
  return (
    <div className="space-y-2">
      <Button
        variant={liked ? 'primary' : 'soft'}
        aria-pressed={liked}
        disabled={like.isPending}
        onClick={() => (account ? like.mutate(!liked) : setAsk(true))}
      >
        <Heart aria-hidden="true" className={cn('size-5', liked && 'fill-current')} />
        {t(liked ? 'community.liked' : 'community.like')} · {formatNumber(post.likes, lang)}
      </Button>
      {ask && !account && <SignInHint textKey="community.signInToLike" />}
      {like.isError && <Notice tone="warn">{t(communityErrorKey(like.error))}</Notice>}
    </div>
  );
}

function Comment({ postId, comment, canDelete }: { postId: string; comment: CommentDto; canDelete: boolean }) {
  const { t } = useTranslation();
  const lang = useSettings((s) => s.language);
  const remove = useMutation({ mutationFn: () => deleteComment(postId, comment.id) });
  return (
    <li className="flex gap-3">
      <Avatar name={comment.authorName} className="size-9 text-sm" />
      <div className="min-w-0 flex-1 rounded-2xl bg-tint/60 px-3 py-2">
        <p className="text-sm"><span className="font-semibold text-canopy">{isolate(comment.authorName)}</span> <span className="text-muted">· {formatTime(Date.parse(comment.createdAt), lang)}</span></p>
        <p dir="auto" className="whitespace-pre-line break-words">{comment.text}</p>
        {canDelete && (
          <button type="button" onClick={() => remove.mutate()} disabled={remove.isPending} className="mt-1 inline-flex min-h-12 items-center gap-1 text-sm font-semibold text-clay disabled:opacity-50">
            <Trash2 aria-hidden="true" className="size-4" />{t('community.deleteComment')}
          </button>
        )}
        {remove.isError && <p role="alert" className="text-sm text-clay">{t(communityErrorKey(remove.error))}</p>}
      </div>
    </li>
  );
}

function CommentForm({ postId }: { postId: string }) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const send = useMutation({ mutationFn: () => addComment(postId, text.trim()), onSuccess: () => setText('') });
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) send.mutate();
      }}
    >
      <label htmlFor="comment-text" className="block font-semibold">{t('community.addComment')}</label>
      <textarea id="comment-text" dir="auto" value={text} onChange={(e) => setText(e.target.value)} maxLength={COMMUNITY_LIMITS.comment} rows={2} placeholder={t('community.commentPlaceholder')} className={inputClass} />
      {send.isError && <Notice tone="warn">{t(communityErrorKey(send.error))}</Notice>}
      <Button type="submit" disabled={!text.trim() || send.isPending}><Send aria-hidden="true" className="size-5 rtl:-scale-x-100" />{send.isPending ? t('common.loading') : t('community.send')}</Button>
    </form>
  );
}

function Report({ postId }: { postId: string }) {
  const { t } = useTranslation();
  const { account } = useAccount();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<PostReportReason | null>(null);
  const send = useMutation({ mutationFn: () => reportPost(postId, reason ?? 'other') });

  if (send.isSuccess) return <Notice>{t('community.report.thanks')}</Notice>;
  if (!open) return <Button variant="ghost" onClick={() => setOpen(true)}><Flag aria-hidden="true" className="size-5" />{t('community.report.open')}</Button>;
  if (!account) return <SignInHint textKey="community.report.signIn" />;
  return (
    <form
      className="w-full space-y-3 rounded-2xl border border-line bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (reason) send.mutate();
      }}
    >
      <fieldset>
        <legend className="mb-2 font-semibold">{t('community.report.why')}</legend>
        <div className="space-y-1">
          {POST_REPORT_REASONS.map((r) => (
            <label key={r} className="flex min-h-12 items-center gap-3 rounded-xl px-2 hover:bg-tint">
              <input type="radio" name="post-report-reason" checked={reason === r} onChange={() => setReason(r)} className="size-5 accent-leaf" />{t(`community.report.reasons.${r}`)}
            </label>
          ))}
        </div>
      </fieldset>
      {send.isError && <Notice tone="warn">{t(communityErrorKey(send.error))}</Notice>}
      <div className="flex gap-2">
        <Button type="submit" variant="danger" disabled={!reason || send.isPending}>{t('community.report.send')}</Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>{t('common.cancel')}</Button>
      </div>
    </form>
  );
}

function DeletePost({ postId }: { postId: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const refresh = useRefreshCommunity();
  const [confirm, setConfirm] = useState(false);
  const remove = useMutation({
    mutationFn: () => deletePost(postId),
    onSuccess: () => {
      void refresh();
      navigate('/community', { replace: true });
    },
  });
  if (!confirm) return <Button variant="danger" onClick={() => setConfirm(true)}><Trash2 aria-hidden="true" className="size-5" />{t('community.deletePost')}</Button>;
  return (
    <div className="w-full space-y-2 rounded-2xl border border-line bg-surface p-4">
      <p className="font-semibold">{t('community.deleteConfirm')}</p>
      {remove.isError && <Notice tone="warn">{t(communityErrorKey(remove.error))}</Notice>}
      <div className="flex gap-2">
        <Button variant="danger" onClick={() => remove.mutate()} disabled={remove.isPending}>{t('common.delete')}</Button>
        <Button variant="ghost" onClick={() => setConfirm(false)}>{t('common.cancel')}</Button>
      </div>
    </div>
  );
}

export function PostPage() {
  const { t } = useTranslation();
  const lang = useSettings((s) => s.language);
  const { id = '' } = useParams();
  const { post, detail, loading, online, gone } = usePost(id);
  const { account } = useAccount();
  const [photo, setPhoto] = useState(0);

  const back = <Link to="/community" className="inline-flex min-h-12 items-center gap-1 font-semibold text-leaf"><ChevronLeft aria-hidden="true" className="size-5 rtl:rotate-180" />{t('community.back')}</Link>;
  if (loading) return <section className="pt-2">{back}<p role="status" className="py-10 text-center text-muted">{t('community.loading')}</p></section>;
  if (!post) return <section className="space-y-4 pt-2">{back}<Notice tone="warn">{t(online || gone ? 'community.errors.notFound' : 'community.postOffline')}</Notice></section>;

  const mine = !!account && post.authorId === account.id;
  const share = () => void shareText([post.text.slice(0, 140), `${window.location.origin}/community/post/${post.id}`].join('\n'));

  return (
    <section className="mx-auto max-w-2xl space-y-4 pt-2">
      {back}
      <article className="space-y-4 rounded-2xl border border-line bg-surface p-4">
        <Byline post={post} />
        <PostTags post={post} />
        <p dir="auto" className="whitespace-pre-line break-words text-lg">{post.text}</p>
        {post.photoIds.length > 0 && (
          <div className="space-y-2">
            <AdPhoto id={post.photoIds[photo]} alt={t('community.photoN', { n: photo + 1 })} className="aspect-[4/3] w-full rounded-xl" />
            {post.photoIds.length > 1 && (
              <div className="flex gap-2">
                {post.photoIds.map((p, i) => (
                  <button key={p} type="button" onClick={() => setPhoto(i)} aria-label={t('community.photoN', { n: i + 1 })} aria-pressed={photo === i} className={`overflow-hidden rounded-xl border-2 ${photo === i ? 'border-leaf' : 'border-transparent'}`}>
                    <AdPhoto id={p} alt="" className="size-16" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-start gap-2">
          <LikeButton post={detail} />
          <Button variant="soft" onClick={share}><Share2 aria-hidden="true" className="size-5" />{t('community.sharePost')}</Button>
        </div>
      </article>

      <section aria-labelledby="comments-title" className="space-y-3">
        <h2 id="comments-title" className="text-lg font-bold text-canopy">{t('community.commentsTitle', { n: formatNumber(detail?.commentList.length ?? post.comments, lang) })}</h2>
        {!online && <Notice icon={<WifiOff aria-hidden="true" className="size-5" />}>{t('community.commentsOffline')}</Notice>}
        {detail && detail.commentList.length === 0 && <p className="text-muted">{t('community.noComments')}</p>}
        {detail && (
          <ul className="space-y-3">
            {detail.commentList.map((c) => <Comment key={c.id} postId={post.id} comment={c} canDelete={!!account && (c.authorId === account.id || mine)} />)}
          </ul>
        )}
        {online && detail && (account ? <CommentForm postId={post.id} /> : <SignInHint textKey="community.signInToComment" />)}
      </section>

      <div className="flex flex-wrap gap-2 border-t border-line pt-4">{mine ? <DeletePost postId={post.id} /> : <Report postId={post.id} />}</div>
    </section>
  );
}
