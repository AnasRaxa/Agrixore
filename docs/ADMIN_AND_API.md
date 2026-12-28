# Admin dashboard and API

The API (`apps/api`) serves mandi prices. The admin dashboard (`apps/admin`) is where an operator types those prices in by hand. The farmer app shows them on the Mandi screen through the existing `GET /api/v1/mandi/prices/latest`.

```
Admin dashboard --(sign in, set prices)--> API (+ MongoDB) <--(read prices)-- Farmer app (PWA)
   /admin/                                  /api/v1                            Mandi screen
```

The API also serves the built dashboard at `/admin/`, so there is **one deployment** and the sign-in cookie never leaves your own site.

Manual prices are stored like any other price (`source: "manual"`, `sample: false`). The API also ships real AMIS Punjab prices (`source: "AMIS Punjab (via saabkuch.pk)"`, see `apps/api/src/modules/mandi/bundled.ts`), added once when it starts. They are not edited in the dashboard; a manual price for the same crop, mandi and date replaces one. There is no made-up price data anywhere in the app.

## Run it on your computer (no database needed)

```bash
pnpm install
cp apps/api/.env.example apps/api/.env      # then set JWT_SECRET and the ADMIN_DEV_* lines (see the file)
pnpm --filter @agrixore/admin build         # builds the dashboard so the API can serve it
pnpm dev:api                                # API on http://localhost:4000, dashboard at http://localhost:4000/admin/
```

With no `MONGODB_URI` the API keeps everything in memory (it forgets prices when it restarts), and `ADMIN_DEV_EMAIL` / `ADMIN_DEV_PASSWORD` create the sign-in for you. Use this to try the dashboard.
For live reloading while editing the dashboard, also run `pnpm dev:admin` and open http://localhost:5174/admin/.

To see the prices in the farmer app: `echo "VITE_API_BASE_URL=http://localhost:4000" > apps/web/.env.local`, then `pnpm dev:web`.

### With a real database

Put a MongoDB connection string in `MONGODB_URI` (a free Atlas cluster, or `docker run -p 27017:27017 mongo:8`). Now prices persist, and admin accounts are real:

```bash
pnpm --filter @agrixore/api admin:create    # asks for an email and a password (12+ characters)
pnpm --filter @agrixore/api admin:create -- --reset-password
```

There is no public sign-up, and `ADMIN_DEV_*` is refused when a database or production mode is used.

## Using the dashboard

- **Dashboard:** prices saved, what was entered today, and which commodities have a manual price from the last 7 days.
- **Mandi prices > Set prices:** choose a district and a market date, type the lowest, typical and highest price (PKR per 40 kg) for each commodity, then Save. Leave a row empty to skip it. Saving again for the same commodity, district and date replaces the earlier entry. "Fill empty rows with the last saved prices" copies your own earlier values as a starting point; check them before saving.
- **Price history:** every saved price. Edit loads it into the form; Delete removes it, and farmers stop seeing it.
- Rules (enforced by the dashboard and the API): whole rupees, lowest <= typical <= highest, no future dates.
- Farmers see a change the next time their app refreshes. The API lets browsers reuse a price response for 5 minutes and the app refreshes at most every 30 minutes while open.
- The farmer app shows the newest price per commodity and district, with its market date. Delete a price you no longer want shown.

## Deploy

The API and the dashboard are deployed with the farmer app, on the same Vercel project: the API runs as a function at `/api/*` and the dashboard is served at `/admin/`. Settings (`MONGODB_URI`, `JWT_SECRET`, `CORS_ORIGINS`), Atlas network access and the first admin account: see [`DEPLOYMENT.md`](DEPLOYMENT.md).

The API can still run as a long-lived Node server elsewhere (`pnpm --filter @agrixore/api build && pnpm --filter @agrixore/api start`, health check `/api/v1/health/ready`); it then serves the built dashboard itself.

## Security design

- Passwords are hashed with scrypt (built into Node, no native add-on) with a random salt per account.
- The session is a signed token in an **HttpOnly, SameSite=Strict, path-limited** cookie that page scripts cannot read. It expires after `ADMIN_SESSION_HOURS` (default 12). Each request also checks that the account still exists, so removing an admin ends their session.
- Wrong email and wrong password give the same answer and take the same time. Failed sign-ins are rate limited (10 per 15 minutes per address).
- A request that changes data must come from this same site. Another website, even the farmer app, is refused (403).
- Every input is validated with zod; errors never include internals; request size is limited; helmet sets security headers.
- Prices are public by design. Everything under `/api/v1/admin` needs a session and sends `Cache-Control: no-store`.

## API reference

Success: `{ "data": ..., "meta": ... }`. Error: `{ "error": { "code", "message", "details?" } }`.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/v1/mandi/prices/latest`, `/prices`, `/commodities`, `/markets` | none | Existing public endpoints (see `apps/api/README.md`) |
| POST | `/api/v1/admin/auth/login`, `/logout` | none | Sign in (sets the cookie) / out |
| GET | `/api/v1/admin/auth/me` | admin | Who is signed in |
| GET | `/api/v1/admin/summary` | admin | Dashboard overview |
| GET | `/api/v1/admin/prices?commodity=&district=&from=&to=&page=&limit=` | admin | Manual prices, newest first |
| PUT | `/api/v1/admin/prices` | admin | Create or update up to 200 prices: `{ "prices": [{ commodityId, districtId, marketDate, min, modal, max }] }` |
| DELETE | `/api/v1/admin/prices/:id` | admin | Delete one manual price |
| GET | `/api/v1/community/posts` | none | Kisan Community feed (newest 200 visible posts) |
| GET | `/api/v1/community/posts/:id` | optional farmer token | One post with comments (`likedByMe` when signed in) |
| POST | `/api/v1/community/posts` | farmer | Share a post: `{ "post": { text, topic, cropId?, districtId }, "photos": [base64 JPEG, up to 3] }` |
| DELETE | `/api/v1/community/posts/:id` | farmer (author) | Delete own post with its photos and comments |
| PUT | `/api/v1/community/posts/:id/like` | farmer | `{ "liked": true \| false }` |
| POST / DELETE | `/api/v1/community/posts/:id/comments`, `/comments/:commentId` | farmer | Add a comment / delete one (its writer or the post's author) |
| POST | `/api/v1/community/posts/:id/report` | farmer | `{ "reason" }`; 3 reports hide the post |
| GET | `/api/v1/admin/community/posts?view=reported\|hidden\|all` | admin | Posts to check |
| POST | `/api/v1/admin/community/posts/:id/hide` | admin | `{ "hidden": true \| false }` (showing again clears the reports) |
| DELETE | `/api/v1/admin/community/posts/:id` | admin | Delete a post with its photos and comments |

## Tests

```bash
pnpm --filter @agrixore/api test            # no database needed
TEST_MONGODB_URI=mongodb://127.0.0.1:27017/agrixore_test pnpm --filter @agrixore/api test   # also runs the real-database tests
```

The second form **empties the price collection** of that database, so use a throwaway one. The in-memory and MongoDB repositories run the same behaviour tests, so they cannot drift apart.

## Troubleshooting

- *Dashboard cannot sign in:* `JWT_SECRET` is not set (the API answers 404 for `/api/v1/admin`), or no admin account exists yet (`admin:create`). Locally, `/admin/` on port 4000 shows 404 until the dashboard is built (`pnpm --filter @agrixore/admin build`).
- *The API will not start:* it validates its settings on startup and prints which one is wrong.
- *Farmer app shows no prices:* the API is not set up yet (`/api/v1/health/ready` answers 503), or, in local development, `VITE_API_BASE_URL` is not set.
- *Cannot sign in after many wrong passwords:* wait 15 minutes.
