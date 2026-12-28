import { useLiveQuery } from 'dexie-react-hooks';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { CommentDto, PostDetailDto, PostDto, PostInput, PostReportReason } from '@agrixore/shared';
import { communityCacheRepo } from '../../db/community';
import { accountRepo } from '../../db/market';
import { hasApi } from '../../lib/apiBase';
import { useOnline } from '../../lib/online';
import { MarketError, errorKey, farmerCall, signedInCall } from '../market';

const path = (id: string) => `/posts/${encodeURIComponent(id)}`;

/** The newest posts, offline-first: the saved copy shows at once and is refreshed in the background when online. */
export function useFeed() {
  const online = useOnline();
  const cached = useLiveQuery(async () => ({ r: await communityCacheRepo.feed() }), []);
  const query = useQuery({
    queryKey: ['community', 'feed'],
    enabled: online && hasApi(),
    staleTime: 60_000,
    retry: 1,
    queryFn: async ({ signal }) => {
      await communityCacheRepo.putFeed(await farmerCall<PostDto[]>('community', 'GET', '/posts', { signal }));
      return true;
    },
  });
  const r = cached?.r;
  return {
    posts: r?.posts ?? [],
    fetchedAt: r?.fetchedAt ?? null,
    loading: cached === undefined || (!r && query.fetchStatus === 'fetching'),
    online,
    isError: query.isError,
  };
}

/**
 * One post with its comments. Shows the saved copy (or the feed's copy, without comments) at once, then downloads it
 * again when online. Signed-in farmers also learn whether they liked it.
 */
export function usePost(id: string) {
  const online = useOnline();
  const cached = useLiveQuery(async () => ({ d: await communityCacheRepo.detail(id), feed: (await communityCacheRepo.feed())?.posts.find((p) => p.id === id) }), [id]);
  const query = useQuery({
    queryKey: ['community', 'post', id],
    enabled: online && hasApi(),
    retry: false,
    queryFn: async ({ signal }) => {
      const token = (await accountRepo.get())?.token;
      try {
        await communityCacheRepo.putDetail(await farmerCall<PostDetailDto>('community', 'GET', path(id), { signal, token }));
      } catch (e) {
        // A post that was removed or hidden also leaves this phone.
        if (e instanceof MarketError && e.status === 404) await communityCacheRepo.remove(id);
        throw e;
      }
      return true;
    },
  });
  const detail = cached?.d?.detail ?? null;
  const post: PostDto | null = detail ?? cached?.feed ?? null;
  const gone = query.error instanceof MarketError && query.error.status === 404;
  return {
    post: gone ? null : post,
    detail: gone ? null : detail,
    fetchedAt: cached?.d?.fetchedAt ?? null,
    loading: cached === undefined || (!post && query.fetchStatus === 'fetching'),
    online,
    error: query.error,
    gone,
  };
}

/** After a change: download the feed again. */
export function useRefreshCommunity() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['community'] });
}

export async function createPost(post: PostInput, photos: string[]): Promise<PostDto> {
  const saved = await signedInCall<PostDto>('community', 'POST', '/posts', { post, photos });
  await communityCacheRepo.addToFeed(saved);
  return saved;
}

export async function likePost(id: string, liked: boolean): Promise<void> {
  const r = await signedInCall<{ likes: number; likedByMe: boolean }>('community', 'PUT', `${path(id)}/like`, { liked });
  await communityCacheRepo.setLiked(id, r.likes, r.likedByMe);
}

export async function addComment(id: string, text: string): Promise<void> {
  const c = await signedInCall<CommentDto>('community', 'POST', `${path(id)}/comments`, { text });
  await communityCacheRepo.setComments(id, (list) => [...list, c]);
}

export async function deleteComment(id: string, commentId: string): Promise<void> {
  await signedInCall('community', 'DELETE', `${path(id)}/comments/${encodeURIComponent(commentId)}`);
  await communityCacheRepo.setComments(id, (list) => list.filter((c) => c.id !== commentId));
}

export async function reportPost(id: string, reason: PostReportReason): Promise<void> {
  await signedInCall('community', 'POST', `${path(id)}/report`, { reason });
}

export async function deletePost(id: string): Promise<void> {
  await signedInCall('community', 'DELETE', path(id));
  await communityCacheRepo.remove(id);
}

/** The i18n key for a failed community request. */
export function communityErrorKey(e: unknown): string {
  if (e instanceof MarketError) {
    if (e.code === 'NOT_FOUND') return 'community.errors.notFound';
    if (e.code === 'TOO_MANY_POSTS') return 'community.errors.tooMany';
    if (e.code === 'NOT_ALLOWED') return 'community.errors.notAllowed';
    if (e.code === 'VALIDATION_ERROR' && !e.details.some((d) => /photos/i.test(d.path))) return 'community.errors.check';
  }
  return errorKey(e);
}
