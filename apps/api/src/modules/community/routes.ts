import { Router, type RequestHandler, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { ok } from '../../lib/http';
import { noStore } from '../../middleware/admin';
import { unauthorized } from '../admin/errors';
import type { FarmerRecord } from '../market/repo';
import type { MarketService } from '../market/service';
import { commentIdParams, commentSchema, createPostSchema, likeSchema, postIdParams, postReportSchema } from './schema';
import type { CommunityService } from './service';

const limiter = (minutes: number, limit: number, message: string) =>
  rateLimit({ windowMs: minutes * 60_000, limit, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: { code: 'RATE_LIMITED', message } } });

const farmerOf = (res: Response): FarmerRecord => res.locals.farmer as FarmerRecord;
const tokenOf = (header: string | undefined) => (header?.startsWith('Bearer ') ? header.slice(7) : undefined);

/**
 * /api/v1/community (Kisan Community): reading is open to everyone; posting, liking, commenting and reporting need
 * the marketplace sign-in (a token in the Authorization header, never a cookie).
 */
export function communityRouter(community: CommunityService, market: MarketService): Router {
  const router = Router();
  const postLimiter = limiter(60, 10, 'Too many posts sent. Try again later.');
  const commentLimiter = limiter(60, 60, 'Too many comments sent. Try again later.');
  const actionLimiter = limiter(60, 120, 'Too many actions. Try again later.');

  const signedIn: RequestHandler = async (req, res, next) => {
    const farmer = await market.authenticate(tokenOf(req.get('authorization')));
    if (!farmer) throw unauthorized();
    res.locals.farmer = farmer;
    next();
  };

  // Not kept by browsers: a farmer must see their own new post or comment at once.
  router.get('/posts', async (_req, res) => {
    res.set('Cache-Control', 'no-cache');
    const posts = await community.feed();
    ok(res, posts, { total: posts.length });
  });

  // Signed-in farmers also learn whether they liked the post, so this answer is never shared between people.
  router.get('/posts/:id', noStore, async (req, res) => {
    const viewer = await market.authenticate(tokenOf(req.get('authorization')));
    ok(res, await community.detail(postIdParams.parse(req.params).id, viewer));
  });

  router.get('/my/posts', noStore, signedIn, async (_req, res) => {
    const posts = await community.myPosts(farmerOf(res));
    ok(res, posts, { total: posts.length });
  });

  router.post('/posts', noStore, postLimiter, signedIn, async (req, res) => {
    const { post, photos } = createPostSchema.parse(req.body);
    res.status(201);
    ok(res, await community.create(farmerOf(res), post, photos));
  });

  router.delete('/posts/:id', noStore, signedIn, async (req, res) => {
    await community.deleteOwn(farmerOf(res), postIdParams.parse(req.params).id);
    ok(res, { ok: true });
  });

  router.put('/posts/:id/like', noStore, actionLimiter, signedIn, async (req, res) => {
    ok(res, await community.like(farmerOf(res), postIdParams.parse(req.params).id, likeSchema.parse(req.body).liked));
  });

  router.post('/posts/:id/comments', noStore, commentLimiter, signedIn, async (req, res) => {
    const { id } = postIdParams.parse(req.params);
    res.status(201);
    ok(res, await community.comment(farmerOf(res), id, commentSchema.parse(req.body).text));
  });

  router.delete('/posts/:id/comments/:commentId', noStore, signedIn, async (req, res) => {
    const { id, commentId } = commentIdParams.parse(req.params);
    await community.deleteComment(farmerOf(res), id, commentId);
    ok(res, { ok: true });
  });

  router.post('/posts/:id/report', noStore, actionLimiter, signedIn, async (req, res) => {
    await community.report(farmerOf(res), postIdParams.parse(req.params).id, postReportSchema.parse(req.body).reason);
    ok(res, { ok: true });
  });

  return router;
}
