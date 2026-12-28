import type { Express } from 'express';
import type { Logger } from 'pino';
import { createApp } from './app';
import type { Config } from './config/env';
import { connectMongo, ensureIndexes } from './db/connect';
import { hashPassword } from './lib/password';
import { CatalogService } from './modules/admin/catalogService';
import type { MandiAdminRepo, MandiCatalogRepo } from './modules/admin/priceRepo';
import type { AdminUserRepo } from './modules/admin/userRepo';
import { InMemoryAdminUserRepo } from './modules/admin/userRepo.memory';
import { MongoAdminUserRepo } from './modules/admin/userRepo.mongo';
import { ensureBundledPrices } from './modules/mandi/bundled';
import { InMemoryMandiRepo } from './modules/mandi/inMemoryRepo';
import { MongoMandiRepo } from './modules/mandi/mongoRepo';
import type { MandiImportRepo, MandiRepo } from './modules/mandi/repo';
import { emptyData } from './modules/mandi/seed';
import { InMemoryCommunityRepo } from './modules/community/inMemoryRepo';
import { MongoCommunityRepo } from './modules/community/mongoRepo';
import type { CommunityRepo } from './modules/community/repo';
import { InMemoryMarketRepo } from './modules/market/inMemoryRepo';
import { MongoMarketRepo } from './modules/market/mongoRepo';
import type { MarketRepo } from './modules/market/repo';
import { InMemoryNoticeRepo } from './modules/notices/inMemoryRepo';
import { MongoNoticeRepo } from './modules/notices/mongoRepo';
import type { NoticeRepo } from './modules/notices/repo';

/**
 * Connects the data stores (MongoDB when MONGODB_URI is set, otherwise empty in-memory stores), makes sure the
 * default crops and the bundled AMIS prices exist, and builds the Express app.
 * Shared by the long-running server (server.ts) and the Vercel function (vercel.ts).
 */
export async function createRuntime(config: Config, logger: Logger): Promise<Express> {
  let mandiRepo: MandiRepo & MandiAdminRepo & MandiCatalogRepo & MandiImportRepo;
  let adminUsers: AdminUserRepo;
  let noticeRepo: NoticeRepo;
  let marketRepo: MarketRepo;
  let communityRepo: CommunityRepo;
  if (config.mongoUri) {
    await connectMongo(config.mongoUri);
    mandiRepo = new MongoMandiRepo();
    noticeRepo = new MongoNoticeRepo();
    marketRepo = new MongoMarketRepo();
    communityRepo = new MongoCommunityRepo();
    adminUsers = new MongoAdminUserRepo();
    await ensureIndexes();
    logger.info('Connected to MongoDB');
  } else {
    mandiRepo = new InMemoryMandiRepo(emptyData);
    noticeRepo = new InMemoryNoticeRepo();
    marketRepo = new InMemoryMarketRepo();
    communityRepo = new InMemoryCommunityRepo();
    const memoryUsers = new InMemoryAdminUserRepo();
    if (config.devAdmin) await memoryUsers.create({ email: config.devAdmin.email, passwordHash: await hashPassword(config.devAdmin.password) });
    adminUsers = memoryUsers;
    logger.warn('No MONGODB_URI set: using in-memory data (not persistent)');
  }

  // A new database starts with the default crops; mandis are added by the admin.
  await new CatalogService(mandiRepo).ensureDefaults();
  // Real prices published by AMIS Punjab, shipped with the code. Added once; never overwrites anything.
  const added = await ensureBundledPrices(mandiRepo);
  if (added > 0) logger.info({ added }, 'Added the bundled AMIS Punjab prices');

  const admin = config.jwtSecret ? { users: adminUsers, prices: mandiRepo } : undefined;
  if (admin) logger.info('Admin API enabled');
  else logger.warn('Admin dashboard, marketplace and community are off: set JWT_SECRET (32+ characters) to turn them on');

  return createApp({ config, logger, mandiRepo, noticeRepo, marketRepo, communityRepo, admin });
}
