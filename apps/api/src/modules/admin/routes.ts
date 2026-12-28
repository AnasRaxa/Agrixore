import { Router, type CookieOptions, type RequestHandler } from 'express';
import type { Config } from '../../config/env';
import { AppError } from '../../lib/errors';
import { ok } from '../../lib/http';
import { SESSION_COOKIE, SESSION_COOKIE_PATH, currentAdmin, noStore, requireAdmin, sameSiteGuard } from '../../middleware/admin';
import type { AdminPriceService } from './priceService';
import type { AuthService } from './authService';
import type { CatalogService } from './catalogService';
import { noticeIdParams, noticeInputSchema, noticeListQuery } from '../notices/schema';
import type { NoticeService } from '../notices/service';
import { adIdParams, adminAdsQuery, blockSchema, farmerIdParams, rejectSchema } from '../market/schema';
import type { MarketService } from '../market/service';
import { adminPostsQuery, hideSchema, postIdParams } from '../community/schema';
import type { CommunityService } from '../community/service';
import { adminPricesQuery, catalogIdParams, commodityInputSchema, idParams, loginSchema, marketInputSchema, priceBatchSchema } from './schema';

interface Deps { config: Config; auth: AuthService; prices: AdminPriceService; catalog: CatalogService; notices: NoticeService; market: MarketService; community: CommunityService; loginLimiter: RequestHandler }

/** /api/v1/admin: sign-in, crops, mandis and prices for the dashboard. Input is parsed with zod; failures reach the shared error handler. */
export function adminRouter({ config, auth, prices, catalog, notices, market, community, loginLimiter }: Deps): Router {
  const router = Router();
  router.use(noStore, sameSiteGuard);

  const cookie: CookieOptions = { httpOnly: true, secure: config.cookieSecure, sameSite: 'strict', path: SESSION_COOKIE_PATH };

  router.post('/auth/login', loginLimiter, async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const result = await auth.login(email, password);
    // The same message for a wrong email and a wrong password, so nobody can find out which emails exist.
    if (!result) throw new AppError(401, 'INVALID_CREDENTIALS', 'The email or password is not correct.');
    res.cookie(SESSION_COOKIE, result.token, { ...cookie, maxAge: config.adminSessionHours * 3_600_000 });
    ok(res, result.admin);
  });

  router.post('/auth/logout', (_req, res) => {
    res.clearCookie(SESSION_COOKIE, cookie);
    ok(res, { ok: true });
  });

  const guard = requireAdmin(auth);

  router.get('/auth/me', guard, (_req, res) => {
    ok(res, currentAdmin(res));
  });

  router.get('/summary', guard, async (_req, res) => {
    ok(res, await prices.summary());
  });

  router.get('/prices', guard, async (req, res) => {
    const q = adminPricesQuery.parse(req.query);
    const { items, total } = await prices.list({ commodityId: q.commodity, districtId: q.district, marketId: q.market, from: q.from, to: q.to }, q.page, q.limit);
    ok(res, items, { page: q.page, pageSize: q.limit, total });
  });

  // Create or update prices. Sending the same crop, mandi and date again replaces the earlier entry.
  router.put('/prices', guard, async (req, res) => {
    const batch = priceBatchSchema.parse(req.body);
    const saved = await prices.save(batch.prices, currentAdmin(res).email);
    ok(res, saved, { total: saved.length });
  });

  router.delete('/prices/:id', guard, async (req, res) => {
    const { id } = idParams.parse(req.params);
    await prices.remove(id);
    ok(res, { ok: true });
  });

  // ---- crops

  router.get('/commodities', guard, async (_req, res) => {
    ok(res, await catalog.listCommodities());
  });

  router.post('/commodities', guard, async (req, res) => {
    res.status(201);
    ok(res, await catalog.createCommodity(commodityInputSchema.parse(req.body)));
  });

  router.put('/commodities/:id', guard, async (req, res) => {
    const { id } = catalogIdParams.parse(req.params);
    ok(res, await catalog.updateCommodity(id, commodityInputSchema.parse(req.body)));
  });

  router.delete('/commodities/:id', guard, async (req, res) => {
    const { id } = catalogIdParams.parse(req.params);
    await catalog.deleteCommodity(id);
    ok(res, { ok: true });
  });

  // ---- mandis

  router.get('/markets', guard, async (_req, res) => {
    ok(res, await catalog.listMarkets());
  });

  router.post('/markets', guard, async (req, res) => {
    res.status(201);
    ok(res, await catalog.createMarket(marketInputSchema.parse(req.body)));
  });

  router.put('/markets/:id', guard, async (req, res) => {
    const { id } = catalogIdParams.parse(req.params);
    ok(res, await catalog.updateMarket(id, marketInputSchema.parse(req.body)));
  });

  router.delete('/markets/:id', guard, async (req, res) => {
    const { id } = catalogIdParams.parse(req.params);
    await catalog.deleteMarket(id);
    ok(res, { ok: true });
  });

  // ---- Kisan Board notices

  router.get('/notices', guard, async (req, res) => {
    const q = noticeListQuery.parse(req.query);
    const items = await notices.listAll(q.status);
    ok(res, items, { total: items.length });
  });

  router.post('/notices', guard, async (req, res) => {
    const saved = await notices.create(noticeInputSchema.parse(req.body), currentAdmin(res).email);
    res.status(201);
    ok(res, saved);
  });

  router.put('/notices/:id', guard, async (req, res) => {
    const { id } = noticeIdParams.parse(req.params);
    ok(res, await notices.update(id, noticeInputSchema.parse(req.body), currentAdmin(res).email));
  });

  router.delete('/notices/:id', guard, async (req, res) => {
    const { id } = noticeIdParams.parse(req.params);
    await notices.remove(id);
    ok(res, { ok: true });
  });

  // ---- marketplace: checking ads and farmer accounts

  router.get('/market/ads', guard, async (req, res) => {
    const items = await market.adminAds(adminAdsQuery.parse(req.query).view);
    ok(res, items, { total: items.length });
  });

  router.post('/market/ads/:id/approve', guard, async (req, res) => {
    await market.approve(adIdParams.parse(req.params).id);
    ok(res, { ok: true });
  });

  router.post('/market/ads/:id/reject', guard, async (req, res) => {
    const { id } = adIdParams.parse(req.params);
    await market.reject(id, rejectSchema.parse(req.body).reason);
    ok(res, { ok: true });
  });

  router.delete('/market/ads/:id', guard, async (req, res) => {
    await market.adminDelete(adIdParams.parse(req.params).id);
    ok(res, { ok: true });
  });

  router.get('/market/farmers', guard, async (_req, res) => {
    const items = await market.listFarmers();
    ok(res, items, { total: items.length });
  });

  router.post('/market/farmers/:id/block', guard, async (req, res) => {
    const { id } = farmerIdParams.parse(req.params);
    await market.setBlocked(id, blockSchema.parse(req.body).blocked);
    ok(res, { ok: true });
  });

  // Gives a farmer who forgot their password a new one. The admin first calls the account's number to check it is them.
  router.post('/market/farmers/:id/reset-password', guard, async (req, res) => {
    ok(res, await market.resetPassword(farmerIdParams.parse(req.params).id));
  });

  // ---- Kisan Community: reported posts are hidden after a few reports until the admin decides
  router.get('/community/posts', guard, async (req, res) => {
    const items = await community.adminPosts(adminPostsQuery.parse(req.query).view);
    ok(res, items, { total: items.length });
  });

  router.post('/community/posts/:id/hide', guard, async (req, res) => {
    await community.setHidden(postIdParams.parse(req.params).id, hideSchema.parse(req.body).hidden);
    ok(res, { ok: true });
  });

  router.delete('/community/posts/:id', guard, async (req, res) => {
    await community.adminDelete(postIdParams.parse(req.params).id);
    ok(res, { ok: true });
  });

  return router;
}
