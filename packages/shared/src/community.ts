/**
 * Kisan Community: farmers share posts (text and up to three photos) about their fields, like them and comment.
 * Posts appear at once. Farmers can report a post; after a few reports it is hidden until the admin looks at it.
 * Accounts are the same phone + password accounts as the marketplace.
 */

export const POST_TOPICS = ['field', 'pest', 'weather', 'harvest', 'question', 'tip'] as const;
export type PostTopic = (typeof POST_TOPICS)[number];

export const COMMUNITY_LIMITS = {
  text: 1000,
  comment: 500,
  maxPhotos: 3,
  /** Posts a farmer can send in one day. */
  postsPerDay: 20,
  /** Most posts sent to phones at once. */
  feedSize: 200,
  /** Most comments shown under one post. */
  commentsPerPost: 300,
} as const;

/** A post with this many reports is hidden until the admin decides. */
export const AUTO_HIDE_POST_REPORTS = 3;

export const POST_REPORT_REASONS = ['spam', 'offensive', 'wrong_info', 'not_farming', 'other'] as const;
export type PostReportReason = (typeof POST_REPORT_REASONS)[number];

/** What the farmer writes. */
export interface PostInput {
  text: string;
  topic: PostTopic;
  /** Optional crop the post is about (a mandi crop id such as "wheat"). */
  cropId?: string;
  districtId: string;
}

/** A post as every farmer sees it. */
export interface PostDto extends PostInput {
  id: string;
  authorId: string;
  authorName: string;
  photoIds: string[];
  likes: number;
  comments: number;
  createdAt: string;
}

/** A post with its comments, and what the signed-in farmer did with it. */
export interface PostDetailDto extends PostDto {
  likedByMe: boolean;
  commentList: CommentDto[];
}

export interface CommentDto { id: string; authorId: string; authorName: string; text: string; createdAt: string }

/** A post as the admin sees it. */
export interface AdminPostDto extends PostDto {
  hidden: boolean;
  authorPhone: string;
  authorBlocked: boolean;
  reports: Array<{ reason: PostReportReason; at: string }>;
}
