import { Router, type RequestHandler, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { ok } from '../../lib/http';
import { noStore } from '../../middleware/admin';
import { unauthorized } from '../admin/errors';
import type { FarmerRecord } from './repo';
import { adIdParams, createAdSchema, deleteAccountSchema, photoParams, profileSchema, reportSchema, signInSchema, signUpSchema, updateAdSchema } from './schema';
import type { MarketService } from './service';

const limiter = (minutes: number, limit: number, message: string, skipSuccessfulRequests = false) =>
  rateLimit({ windowMs: minutes * 60_000, limit, skipSuccessfulRequests, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: { code: 'RATE_LIMITED', message } } });

const farmerOf = (res: Response): FarmerRecord => res.locals.farmer as FarmerRecord;

/**
 * /api/v1/market: browsing is open to everyone; posting, reporting and the account need a sign-in.
 * Farmers sign in with a token in the Authorization header (not a cookie), so other websites cannot act for them.
 */
export function marketRouter(market: MarketService): Router {
  const router = Router();
  // Only failed attempts count, so farmers are not locked out by their own sign-ins.
  const authLimiter = limiter(15, 10, 'Too many attempts. Try again in a few minutes.', true);
  // Successful signups count too, so one address cannot mass-create accounts to report-hide content.
  const signupLimiter = limiter(60, 10, 'Too many new accounts from this network. Try again later.');
  const postLimiter = limiter(60, 20, 'Too many ads sent. Try again later.');
  const contactLimiter = limiter(60, 60, 'Too many numbers opened. Try again later.');
  const reportLimiter = limiter(60, 20, 'Too many reports. Try again later.');

  const signedIn: RequestHandler = async (req, res, next) => {
    const header = req.get('authorization') ?? '';
    const farmer = await market.authenticate(header.startsWith('Bearer ') ? header.slice(7) : undefined);
    if (!farmer) throw unauthorized();
    res.locals.farmer = farmer;
    next();
  };

  // ---- account
  router.post('/auth/signup', noStore, signupLimiter, async (req, res) => {
    res.status(201);
    ok(res, await market.signUp(signUpSchema.parse(req.body)));
  });
  router.post('/auth/signin', noStore, authLimiter, async (req, res) => {
    const { phone, password } = signInSchema.parse(req.body);
    ok(res, await market.signIn(phone, password));
  });
  router.get('/me', noStore, signedIn, (_req, res) => {
    ok(res, market.account(farmerOf(res)));
  });
  router.put('/me', noStore, signedIn, async (req, res) => {
    ok(res, await market.updateProfile(farmerOf(res), profileSchema.parse(req.body)));
  });
  router.delete('/me', noStore, authLimiter, signedIn, async (req, res) => {
    await market.deleteAccount(farmerOf(res), deleteAccountSchema.parse(req.body).password);
    ok(res, { ok: true });
  });

  // ---- browsing
  router.get('/ads', async (_req, res) => {
    res.set('Cache-Control', 'public, max-age=60');
    const ads = await market.listPublic();
    ok(res, ads, { total: ads.length });
  });
  router.get('/ads/:id', async (req, res) => {
    res.set('Cache-Control', 'public, max-age=60');
    ok(res, await market.getPublic(adIdParams.parse(req.params).id));
  });
  router.get('/ads/:id/contact', noStore, contactLimiter, async (req, res) => {
    ok(res, await market.contact(adIdParams.parse(req.params).id));
  });
  router.post('/ads/:id/report', noStore, reportLimiter, signedIn, async (req, res) => {
    const { reason, note } = reportSchema.parse(req.body);
    await market.report(farmerOf(res), adIdParams.parse(req.params).id, reason, note);
    ok(res, { ok: true });
  });
  router.get('/photos/:id', async (req, res) => {
    const data = await market.photo(photoParams.parse(req.params).id);
    if (!data) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Photo not found' } });
      return;
    }
    // A photo never changes (an edited ad gets new photo ids), so phones and the CDN may keep it for good.
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable', 'Cross-Origin-Resource-Policy': 'cross-origin' });
    res.send(data);
  });

  // ---- the seller's own ads
  router.get('/my/ads', noStore, signedIn, async (_req, res) => {
    const ads = await market.myAds(farmerOf(res));
    ok(res, ads, { total: ads.length });
  });
  router.post('/my/ads', noStore, postLimiter, signedIn, async (req, res) => {
    const { ad, photos } = createAdSchema.parse(req.body);
    res.status(201);
    ok(res, await market.createAd(farmerOf(res), ad, photos));
  });
  router.put('/my/ads/:id', noStore, postLimiter, signedIn, async (req, res) => {
    const { id } = adIdParams.parse(req.params);
    const { ad, keepPhotoIds, newPhotos } = updateAdSchema.parse(req.body);
    ok(res, await market.updateAd(farmerOf(res), id, ad, keepPhotoIds, newPhotos));
  });
  router.post('/my/ads/:id/close', noStore, signedIn, async (req, res) => {
    ok(res, await market.closeAd(farmerOf(res), adIdParams.parse(req.params).id));
  });
  router.post('/my/ads/:id/renew', noStore, signedIn, async (req, res) => {
    ok(res, await market.renewAd(farmerOf(res), adIdParams.parse(req.params).id));
  });
  router.delete('/my/ads/:id', noStore, signedIn, async (req, res) => {
    await market.deleteAd(farmerOf(res), adIdParams.parse(req.params).id);
    ok(res, { ok: true });
  });

  return router;
}
