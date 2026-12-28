import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Flag, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { AdminPostDto, PostReportReason, PostTopic } from '@agrixore/shared';
import { ApiError, POST_VIEWS, api, photoUrl, type PostView } from '../api';
import { districtLabel } from '../catalog';
import { Button, Card, Notice, Spinner } from '../components/ui';
import { formatDateTime } from '../lib/format';

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');

const VIEW_LABEL: Record<PostView, string> = { reported: 'Reported', hidden: 'Hidden', all: 'All posts' };
const TOPIC_LABEL: Record<PostTopic, string> = { field: 'My field', pest: 'Pest or disease', weather: 'Weather', harvest: 'Harvest', question: 'Question', tip: 'Tip' };
const REASON_LABEL: Record<PostReportReason, string> = { spam: 'Spam or advertising', offensive: 'Rude or offensive', wrong_info: 'Wrong or harmful advice', not_farming: 'Not about farming', other: 'Something else' };

function PostItem({ post }: { post: AdminPostDto }) {
  const qc = useQueryClient();
  const done = () => void qc.invalidateQueries({ queryKey: ['community'] });
  const hide = useMutation({ mutationFn: (hidden: boolean) => api.hidePost(post.id, hidden), onSuccess: done });
  const del = useMutation({ mutationFn: () => api.deletePost(post.id), onSuccess: done });
  const error = hide.error ?? del.error;

  return (
    <li className="rounded-2xl border border-line p-4">
      <div className="flex flex-col gap-4 sm:flex-row">
        {post.photoIds.length > 0 && (
          <div className="flex shrink-0 gap-2 sm:w-48 sm:flex-col">
            {post.photoIds.map((p, i) => (
              <a key={p} href={photoUrl(p)} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-line bg-paper" aria-label={`Open photo ${i + 1}`}>
                <img src={photoUrl(p)} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover" />
              </a>
            ))}
          </div>
        )}
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="rounded-full bg-tint px-2.5 py-1 text-canopy">{TOPIC_LABEL[post.topic]}</span>
            {post.cropId && <span className="rounded-full bg-paper px-2.5 py-1 text-muted">{post.cropId}</span>}
            {post.hidden && <span className="rounded-full bg-clay px-2.5 py-1 text-white">Hidden from farmers</span>}
            {post.authorBlocked && <span className="rounded-full bg-clay-tint px-2.5 py-1 text-clay">Author blocked</span>}
          </div>
          <p dir="auto" className="whitespace-pre-line break-words">{post.text}</p>
          <p className="text-sm text-muted">{post.authorName} · <span dir="ltr">{post.authorPhone}</span> · {districtLabel(post.districtId)}</p>
          <p className="text-xs text-muted">Shared {formatDateTime(post.createdAt)} · {post.likes} likes · {post.comments} comments</p>
          {post.reports.length > 0 && (
            <div className="rounded-xl bg-grain-tint/60 p-3 text-sm">
              <p className="flex items-center gap-1 font-semibold text-grain"><Flag aria-hidden="true" className="size-4" />{post.reports.length} {post.reports.length === 1 ? 'report' : 'reports'}</p>
              <ul className="mt-1 list-disc space-y-0.5 ps-5">
                {post.reports.map((r, i) => <li key={i}>{REASON_LABEL[r.reason]} <span className="text-muted">({formatDateTime(r.at)})</span></li>)}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap gap-2 pt-2">
            {post.hidden || post.reports.length > 0 ? (
              <Button onClick={() => hide.mutate(false)} disabled={hide.isPending}><Eye aria-hidden="true" className="size-4" />Keep post (clear reports)</Button>
            ) : null}
            {!post.hidden && (
              <Button variant="secondary" onClick={() => hide.mutate(true)} disabled={hide.isPending}><EyeOff aria-hidden="true" className="size-4" />Hide</Button>
            )}
            <Button variant="danger" onClick={() => { if (window.confirm('Delete this post with its photos and comments? This cannot be undone.')) del.mutate(); }} disabled={del.isPending}>
              <Trash2 aria-hidden="true" className="size-4" />Delete
            </Button>
          </div>
          {error && <Notice tone="error" live>{errorText(error)}</Notice>}
        </div>
      </div>
    </li>
  );
}

export function CommunityPage() {
  const [view, setView] = useState<PostView>('reported');
  const posts = useQuery({ queryKey: ['community', 'posts', view], queryFn: () => api.communityPosts(view) });
  return (
    <>
      <div>
        <h1 className="text-2xl font-bold text-canopy">Kisan Community</h1>
        <p className="text-sm text-muted">Posts farmers share about their fields. Posts appear at once; a post with 3 reports is hidden until you decide.</p>
      </div>
      <Notice tone="warn">
        Hide or delete posts that are rude, advertise products, name chemical brands or doses, or are not about farming. To stop a person posting, block them on the Farmers page.
      </Notice>
      <Card>
        <div role="tablist" aria-label="Posts" className="mb-4 flex flex-wrap gap-1">
          {POST_VIEWS.map((v) => (
            <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)} className={`rounded-xl px-3 py-2 text-sm font-semibold ${view === v ? 'bg-leaf text-white' : 'text-canopy hover:bg-tint'}`}>
              {VIEW_LABEL[v]}
            </button>
          ))}
        </div>
        {posts.isPending && <Spinner />}
        {posts.isError && <Notice tone="error" live>Could not load the posts. Please refresh the page.</Notice>}
        {posts.data?.length === 0 && <p className="py-8 text-center text-muted">{view === 'reported' ? 'No reported posts. All caught up.' : 'No posts here.'}</p>}
        {posts.data && posts.data.length > 0 && <ul className="space-y-3">{posts.data.map((p) => <PostItem key={p.id} post={p} />)}</ul>}
      </Card>
    </>
  );
}
