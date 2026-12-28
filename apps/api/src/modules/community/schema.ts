import { z } from 'zod';
import { COMMUNITY_LIMITS, DISTRICT_IDS, POST_REPORT_REASONS, POST_TOPICS } from '@agrixore/shared';
import { photoDataSchema } from '../market/schema';

export const postInputSchema = z.object({
  text: z.string().trim().min(2, 'Write something').max(COMMUNITY_LIMITS.text, 'The post is too long'),
  topic: z.enum(POST_TOPICS),
  cropId: z.string().trim().regex(/^([a-z0-9-]{1,40})?$/, 'Unknown crop').optional().transform((s) => s || undefined),
  districtId: z.enum(DISTRICT_IDS, 'Choose a district from the list'),
});

export const createPostSchema = z.object({
  post: postInputSchema,
  photos: z.array(photoDataSchema).max(COMMUNITY_LIMITS.maxPhotos, `Add at most ${COMMUNITY_LIMITS.maxPhotos} photos`).default([]),
});

export const commentSchema = z.object({ text: z.string().trim().min(1, 'Write a comment').max(COMMUNITY_LIMITS.comment, 'The comment is too long') });
export const likeSchema = z.object({ liked: z.boolean() });
export const postReportSchema = z.object({ reason: z.enum(POST_REPORT_REASONS) });

const objectId = (message: string) => z.string().regex(/^[a-f0-9]{24}$/i, message);
export const postIdParams = z.object({ id: objectId('Unknown post') });
export const commentIdParams = z.object({ id: objectId('Unknown post'), commentId: objectId('Unknown comment') });

export const ADMIN_POST_VIEWS = ['reported', 'hidden', 'all'] as const;
export const adminPostsQuery = z.object({ view: z.enum(ADMIN_POST_VIEWS).default('reported') });
export const hideSchema = z.object({ hidden: z.boolean() });
