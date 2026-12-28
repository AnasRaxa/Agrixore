# apps/api

Node.js + Express 5 + TypeScript modular monolith (see `ARCHITECTURE.md` section 8).

```bash
cp .env.example .env     # optional; defaults work for local development
pnpm dev                 # http://localhost:4000  (in-memory data, no database needed)
pnpm test && pnpm build && pnpm start
```

| Endpoint | Purpose |
|---|---|
| `GET /api/v1/health`, `/health/ready` | Liveness and readiness |
| `GET /api/v1/mandi/commodities`, `/markets` | Reference data |
| `GET /api/v1/mandi/prices`, `/prices/latest` | Prices (paginated list; newest per market) |
| `GET /api/v1/notices` | Kisan Board notices |
| `/api/v1/market/*` | Kisan Market: farmer accounts (phone + password), ads with photos, reports (on only when `JWT_SECRET` is set) |
| `/api/v1/community/*` | Kisan Community: posts with photos, likes, comments, reports. Uses the marketplace accounts and photo store (on only when `JWT_SECRET` is set) |
| `/api/v1/admin/*` | Admin sign-in, prices, crops, mandis, notices, ad approval, community moderation, farmer accounts (on only when `JWT_SECRET` is set). See [`docs/ADMIN_AND_API.md`](../../docs/ADMIN_AND_API.md) |

**Data:** no `MONGODB_URI` means in-memory data that is lost on restart, starting with the default crops and the bundled AMIS Punjab prices. Production needs a database. Real prices need a verified source (PRODUCT.md F-MD-05).
**Admin:** `pnpm --filter @agrixore/api admin:create` creates an admin account (needs `MONGODB_URI`). For a quick local try without a database, set `JWT_SECRET` and `ADMIN_DEV_EMAIL` / `ADMIN_DEV_PASSWORD` in `.env`.
**MongoDB:** `MongoMandiRepo` mirrors the in-memory repo. Its manual-price (admin) methods are tested against a MongoDB-compatible database (`TEST_MONGODB_URI`); the `latestPrices` aggregation (`$group` + `$first`) was checked against MongoDB 8.2 on 2026-12-29. With no data, the API starts with the default crops and the bundled AMIS Punjab prices (`src/modules/mandi/bundled.ts`).
