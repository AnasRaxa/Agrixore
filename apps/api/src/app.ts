import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import type { Config } from './config/env';
import { createFarmerSessions, createSessions } from './lib/session';
import { errorHandler, notFound } from './middleware/errorHandler';
import { AuthService } from './modules/admin/authService';
import { CatalogService } from './modules/admin/catalogService';
import { AdminPriceService } from './modules/admin/priceService';
import type { MandiAdminRepo, MandiCatalogRepo } from './modules/admin/priceRepo';
import { adminRouter } from './modules/admin/routes';
import type { AdminUserRepo } from './modules/admin/userRepo';
import { healthRouter } from './modules/health/routes';
import { mandiRouter } from './modules/mandi/routes';
import { InMemoryCommunityRepo } from './modules/community/inMemoryRepo';
import type { CommunityRepo } from './modules/community/repo';
import { communityRouter } from './modules/community/routes';
import { CommunityService } from './modules/community/service';
import { InMemoryMarketRepo } from './modules/market/inMemoryRepo';
import type { MarketRepo } from './modules/market/repo';
import { marketRouter } from './modules/market/routes';
import { MarketService, type MarketOptions } from './modules/market/service';
import { InMemoryNoticeRepo } from './modules/notices/inMemoryRepo';
import type { NoticeRepo } from './modules/notices/repo';
import { noticesRouter } from './modules/notices/routes';
import { NoticeService } from './modules/notices/service';
import type { MandiRepo } from './modules/mandi/repo';
import { MandiService } from './modules/mandi/service';

export interface AppDeps {
  config: Config;
  logger: Logger;
  mandiRepo: MandiRepo;
  /** Kisan Board notices. Defaults to an empty in-memory store. */
  noticeRepo?: NoticeRepo;
  /** Marketplace accounts, ads and photos. Defaults to an empty in-memory store. Needs config.jwtSecret. */
  marketRepo?: MarketRepo;
  /** Kisan Community posts and comments. Defaults to an empty in-memory store. Needs config.jwtSecret (it uses marketplace accounts). */
  communityRepo?: CommunityRepo;
  /** Test hooks for the marketplace (clock, cheaper password hashing). */
  marketOptions?: MarketOptions;
  /** Admin dashboard support. It is enabled only when this is given and config.jwtSecret is set. */
  admin?: { users: AdminUserRepo; prices: MandiAdminRepo & MandiCatalogRepo; /** Clock for tests. */ now?: () => Date };
}

/** Builds the Express app. No side effects (no listening, no database connection), so tests can call it freely. */
export function createApp({ config, logger, mandiRepo, noticeRepo = new InMemoryNoticeRepo(), marketRepo = new InMemoryMarketRepo(), communityRepo = new InMemoryCommunityRepo(), marketOptions, admin }: AppDeps): express.Express {
  const app = express();
  app.disable('x-powered-by');
  // Behind one reverse proxy in production (needed for correct client IPs in rate limiting).
  app.set('trust proxy', config.env === 'production' ? 1 : false);

  app.use(
    pinoHttp({
      logger,
      autoLogging: config.env !== 'test',
      genReqId: (_req, res) => {
        const id = randomUUID();
        res.setHeader('x-request-id', id);
        return id;
      },
      redact: ['req.headers.authorization', 'req.headers.cookie'],
    }),
  );
  app.use(helmet());
  app.use(
    cors((req, callback) =>
      callback(null, {
        // Requests without an Origin header (curl, server-to-server) are allowed; browsers must be on the allowlist.
        origin: (origin, cb) => cb(null, !origin || config.corsOrigins.includes(origin)),
        // Only the marketplace and the Kisan Community take writes from the farmer app (signed in with a token header, never a cookie).
        ...(req.url.startsWith('/api/v1/market/') || req.url.startsWith('/api/v1/community/')
          ? { methods: ['GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'DELETE'], allowedHeaders: ['Content-Type', 'Authorization'] }
          : { methods: ['GET', 'HEAD', 'OPTIONS'] }),
        maxAge: 600,
      }),
    ),
  );
  // Ad photos are cached for good, so they do not count towards the per-minute limit.
  app.use(rateLimit({ windowMs: 60_000, limit: config.rateLimitPerMin, standardHeaders: 'draft-7', legacyHeaders: false, skip: (req) => req.method === 'GET' && req.path.startsWith('/api/v1/market/photos/') }));
  // Ads and community posts carry up to three small photos; every other request stays under the normal small limit.
  app.use('/api/v1/market/my/ads', express.json({ limit: '2mb' }));
  const photoJson = express.json({ limit: '2mb' });
  app.use('/api/v1/community/posts', (req, res, next) => (req.path === '/' ? photoJson(req, res, next) : next()));
  app.use(express.json({ limit: '100kb' }));

  app.use('/api/v1/health', healthRouter({ repo: mandiRepo }));
  app.use('/api/v1/mandi', mandiRouter(new MandiService(mandiRepo)));
  const notices = new NoticeService(noticeRepo, admin?.now);
  app.use('/api/v1/notices', noticesRouter(notices));
  const market = config.jwtSecret ? new MarketService(marketRepo, createFarmerSessions(config.jwtSecret), { ...marketOptions, now: marketOptions?.now ?? admin?.now }) : undefined;
  if (market) app.use('/api/v1/market', marketRouter(market));
  const community = market ? new CommunityService(communityRepo, marketRepo, { now: marketOptions?.now ?? admin?.now }) : undefined;
  if (community && market) {
    market.onAccountDeleted((farmerId) => community.removeAllOf(farmerId));
    app.use('/api/v1/community', communityRouter(community, market));
  }

  if (admin && config.jwtSecret && market && community) {
    app.use(cookieParser());
    const auth = new AuthService(admin.users, createSessions(config.jwtSecret, config.adminSessionHours));
    // Only failed sign-ins count, so a real admin is not locked out by their own successful logins.
    const loginLimiter = rateLimit({
      windowMs: 15 * 60_000,
      limit: 10,
      skipSuccessfulRequests: true,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: { error: { code: 'RATE_LIMITED', message: 'Too many sign-in attempts. Try again in a few minutes.' } },
    });
    app.use(
      '/api/v1/admin',
      adminRouter({ config, auth, prices: new AdminPriceService(admin.prices, admin.prices, admin.now), catalog: new CatalogService(admin.prices), notices, market, community, loginLimiter }),
    );

    // The built dashboard is served from the same site as the API, so its sign-in cookie is first-party.
    const dir = config.adminStaticDir;
    if (dir && existsSync(join(dir, 'index.html'))) {
      app.use('/admin', express.static(dir, { index: false, maxAge: '1h' }));
      app.get('/admin{/*splat}', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(join(dir, 'index.html'));
      });
      app.get('/', (_req, res) => res.redirect('/admin/'));
    }
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
