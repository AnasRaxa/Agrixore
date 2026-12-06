import type { Express } from 'express';
import { pino } from 'pino';
import request from 'supertest';
import { createApp } from '../app';
import { loadConfig } from '../config/env';
import { hashPassword } from '../lib/password';
import { CatalogService } from '../modules/admin/catalogService';
import { InMemoryAdminUserRepo } from '../modules/admin/userRepo.memory';
import { InMemoryMandiRepo } from '../modules/mandi/inMemoryRepo';
import { InMemoryMarketRepo } from '../modules/market/inMemoryRepo';
import { InMemoryNoticeRepo } from '../modules/notices/inMemoryRepo';
import { emptyData, type MandiData } from '../modules/mandi/seed';

/** 12:00 in Pakistan on 2026-10-11. */
export const NOW = new Date('2026-10-11T07:00:00Z');
export const TODAY = '2026-10-11';
export const ADMIN_EMAIL = 'owner@example.com';
export const ADMIN_PASSWORD = 'correct horse battery';

export async function buildAdminApp(opts: { data?: MandiData; env?: Record<string, string>; withAdmin?: boolean; /** false = start with no mandis */ markets?: boolean } = {}): Promise<{ app: Express; repo: InMemoryMandiRepo; market: InMemoryMarketRepo; clock: { now: Date } }> {
  const config = loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent', RATE_LIMIT_PER_MIN: '1000', JWT_SECRET: 'x'.repeat(40), CORS_ORIGINS: 'https://farmer.example', ...opts.env });
  const repo = new InMemoryMandiRepo(opts.data ?? emptyData, () => NOW);
  const catalog = new CatalogService(repo);
  await catalog.ensureDefaults();
  if (opts.markets !== false) for (const m of TEST_MARKETS) await catalog.createMarket(m);
  const users = new InMemoryAdminUserRepo();
  // A low cost keeps tests fast. The stored hash records its own cost, so verification still works.
  await users.create({ email: ADMIN_EMAIL, passwordHash: await hashPassword(ADMIN_PASSWORD, { N: 1024, r: 8, p: 1 }) });
  const market = new InMemoryMarketRepo();
  // Tests may move the marketplace clock forward (for example to let an ad expire).
  const clock = { now: NOW };
  const app = createApp({
    config, logger: pino({ level: 'silent' }), mandiRepo: repo, noticeRepo: new InMemoryNoticeRepo(),
    marketRepo: market, marketOptions: { now: () => clock.now, passwordCost: { N: 1024, r: 8, p: 1 } },
    admin: opts.withAdmin === false ? undefined : { users, prices: repo, now: () => NOW },
  });
  return { app, repo, market, clock };
}

/** A supertest agent that keeps cookies, already signed in as the admin. */
export async function signedInAgent(app: Express) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/admin/auth/login').send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  if (res.status !== 200) throw new Error(`test sign-in failed: ${res.status}`);
  return agent;
}

/** Mandis every test app starts with (ids lahore-grain-market and multan-ghalla-mandi). */
export const TEST_MARKETS = [
  { name: { en: 'Lahore Grain Market', ur: 'لاہور غلہ منڈی' }, districtId: 'lahore', active: true },
  { name: { en: 'Ghalla Mandi', ur: 'غلہ منڈی' }, districtId: 'multan', active: true },
];
export const LAHORE = 'lahore-grain-market';
export const MULTAN = 'multan-ghalla-mandi';

export const price = (over: Record<string, unknown> = {}) => ({ commodityId: 'wheat', marketId: LAHORE, marketDate: TODAY, min: 3800, modal: 4000, max: 4200, ...over });
