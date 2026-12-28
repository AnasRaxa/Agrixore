import { describe, expect, it } from 'vitest';
import type { PostDto } from '@agrixore/shared';
import { filterPosts } from './posts';

/** Test data only. */
const post = (id: string, over: Partial<PostDto> = {}): PostDto => ({
  id, authorId: 'a', authorName: 'Test Farmer', text: 'Test post', topic: 'field', districtId: 'vehari', photoIds: [], likes: 0, comments: 0,
  createdAt: '2026-12-01T05:00:00Z', ...over,
});
const posts = [post('1'), post('2', { topic: 'pest', authorId: 'b' }), post('3', { topic: 'pest' })];

describe('filterPosts', () => {
  it('keeps every post for "all"', () => {
    expect(filterPosts(posts, 'all', null).map((p) => p.id)).toEqual(['1', '2', '3']);
  });
  it('keeps one topic', () => {
    expect(filterPosts(posts, 'pest', null).map((p) => p.id)).toEqual(['2', '3']);
    expect(filterPosts(posts, 'harvest', 'a')).toEqual([]);
  });
  it('keeps the farmer’s own posts, and none when signed out', () => {
    expect(filterPosts(posts, 'mine', 'a').map((p) => p.id)).toEqual(['1', '3']);
    expect(filterPosts(posts, 'mine', null)).toEqual([]);
  });
});
