import type { PostDto, PostTopic } from '@agrixore/shared';

/** What the feed shows: every post, the farmer's own posts, or posts on one topic. */
export type FeedFilter = PostTopic | 'all' | 'mine';

export function filterPosts(posts: PostDto[], filter: FeedFilter, myId: string | null): PostDto[] {
  if (filter === 'all') return posts;
  if (filter === 'mine') return myId ? posts.filter((p) => p.authorId === myId) : [];
  return posts.filter((p) => p.topic === filter);
}
