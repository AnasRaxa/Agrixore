import { fileURLToPath } from 'node:url';
import { pino } from 'pino';
import { createApp } from './app';
import { loadConfig } from './config/env';
import { connectMongo, disconnectMongo, ensureIndexes } from './db/connect';
import { hashPassword } from './lib/password';
import { CatalogService } from './modules/admin/catalogService';
import type { MandiAdminRepo, MandiCatalogRepo } from './modules/admin/priceRepo';
import type { AdminUserRepo } from './modules/admin/userRepo';
import { InMemoryAdminUserRepo } from './modules/admin/userRepo.memory';
import { MongoAdminUserRepo } from './modules/admin/userRepo.mongo';
import { InMemoryMandiRepo } from './modules/mandi/inMemoryRepo';
import { MongoMandiRepo } from './modules/mandi/mongoRepo';
import type { MandiRepo } from './modules/mandi/repo';
import { InMemoryMarketRepo } from './modules/market/inMemoryRepo';
import { MongoMarketRepo } from './modules/market/mongoRepo';
import type { MarketRepo } from './modules/market/repo';
import { InMemoryNoticeRepo } from './modules/notices/inMemoryRepo';
import { MongoNoticeRepo } from './modules/notices/mongoRepo';
import type { NoticeRepo } from './modules/notices/repo';
import { emptyData, sampleData } from './modules/mandi/seed';

const config = loadConfig();
const logger = pino({ level: config.logLevel, redact: ['req.headers.authorization', 'req.headers.cookie'] });

let mandiRepo: MandiRepo & MandiAdminRepo & MandiCatalogRepo;
let adminUsers: AdminUserRepo;
let noticeRepo: NoticeRepo;
let marketRepo: MarketRepo;
if (config.mongoUri) {
  await connectMongo(config.mongoUri);
  mandiRepo = new MongoMandiRepo();
  noticeRepo = new MongoNoticeRepo();
  marketRepo = new MongoMarketRepo();
  adminUsers = new MongoAdminUserRepo();
  await ensureIndexes();
  logger.info('Connected to MongoDB');
} else {
  mandiRepo = new InMemoryMandiRepo(config.seedSampleMandi ? sampleData : emptyData);
  noticeRepo = new InMemoryNoticeRepo();
  marketRepo = new InMemoryMarketRepo();
  const memoryUsers = new InMemoryAdminUserRepo();
  if (config.devAdmin) await memoryUsers.create({ email: config.devAdmin.email, passwordHash: await hashPassword(config.devAdmin.password) });
  adminUsers = memoryUsers;
  logger.warn({ sampleData: config.seedSampleMandi }, 'No MONGODB_URI set: using in-memory data (not persistent)');
}

// A new database starts with the default crops; mandis are added by the admin.
await new CatalogService(mandiRepo).ensureDefaults();

// By default the API also serves the built admin dashboard (apps/admin/dist) when it exists.
const adminStaticDir = config.adminStaticDir ?? fileURLToPath(new URL('../../admin/dist', import.meta.url));
const admin = config.jwtSecret ? { users: adminUsers, prices: mandiRepo } : undefined;
if (admin) logger.info('Admin dashboard enabled at /admin/');
else logger.warn('Admin dashboard and marketplace are off: set JWT_SECRET (32+ characters) to turn them on');

const server = createApp({ config: { ...config, adminStaticDir }, logger, mandiRepo, noticeRepo, marketRepo, admin }).listen(config.port, () => {
  logger.info({ port: config.port, env: config.env }, 'Agrixore API listening');
});
// Fail loudly (for example when the port is already taken by another copy of the API) instead of exiting silently.
server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') logger.fatal({ port: config.port }, `Port ${config.port} is already in use. Stop the other process or set PORT.`);
  else logger.fatal({ err }, 'API server failed to start');
  process.exit(1);
});

function shutdown(signal: string) {
  logger.info({ signal }, 'Shutting down');
  server.close(() => {
    void disconnectMongo().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
