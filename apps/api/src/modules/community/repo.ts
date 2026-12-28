import type { PostReportReason, PostTopic } from '@agrixore/shared';

export interface PostRecord {
  id: string;
  authorId: string;
  text: string;
  topic: PostTopic;
  cropId?: string;
  districtId: string;
  photoIds: string[];
  /** Farmer ids, one like each. */
  likes: string[];
  reports: Array<{ farmerId: string; reason: PostReportReason; at: Date }>;
  /** Hidden from farmers (after too many reports, or by the admin). */
  hidden: boolean;
  createdAt: Date;
}

export interface CommentRecord { id: string; postId: string; authorId: string; text: string; createdAt: Date }

export interface PostFilter {
  /** Only posts farmers may see (not hidden). */
  visible?: boolean;
  authorId?: string;
  /** Only posts with at least one report. */
  reported?: boolean;
  /** Only hidden posts. */
  hidden?: boolean;
}

export type PostPatch = Partial<Pick<PostRecord, 'reports' | 'hidden'>>;

/** Storage for the Kisan Community. Photos are kept in the marketplace photo store. */
export interface CommunityRepo {
  createPost(p: Omit<PostRecord, 'id'>): Promise<PostRecord>;
  postById(id: string): Promise<PostRecord | null>;
  /** Newest first, at most `limit`. */
  listPosts(filter: PostFilter, limit: number): Promise<PostRecord[]>;
  updatePost(id: string, patch: PostPatch): Promise<PostRecord | null>;
  /** Adds or removes one farmer's like. Returns the post after the change, or null when there is no such post. */
  setLike(id: string, farmerId: string, liked: boolean): Promise<PostRecord | null>;
  /** Also deletes the post's comments. */
  deletePost(id: string): Promise<boolean>;
  countPostsSince(authorId: string, since: Date): Promise<number>;

  addComment(c: Omit<CommentRecord, 'id'>): Promise<CommentRecord>;
  commentById(id: string): Promise<CommentRecord | null>;
  /** Oldest first. */
  listComments(postId: string, limit: number): Promise<CommentRecord[]>;
  countComments(postIds: string[]): Promise<Map<string, number>>;
  deleteComment(id: string): Promise<boolean>;
  /** Removes every comment written by this farmer. */
  deleteCommentsBy(authorId: string): Promise<void>;
}
