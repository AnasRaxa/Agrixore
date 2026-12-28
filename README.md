# Agrixore

Offline-first PWA for farmers in Pakistan: on-device crop disease detection (corn, wheat, cotton), weather with irrigation advice, mandi prices, the Kisan Board (local farm news), the Kisan Market (buy, sell or rent farm inputs) and the Kisan Community (farmers share posts and photos from their fields), in Urdu (RTL) and English.

**Read first:** [`PRODUCT.md`](PRODUCT.md) (what), [`ARCHITECTURE.md`](ARCHITECTURE.md) (how), [`CLAUDE.md`](CLAUDE.md) (rules for AI tools).

## Status

| Area | State |
|---|---|
| `apps/web` | Phase 1 frontend built. Disease detection uses the **experimental** v4 model (public-dataset accuracy only; see `ml/reports/model-v4/README.md`) |
| `apps/api` | Health, mandi, Kisan Board, marketplace and community endpoints, admin sign-in, manual price entry, ad approval, post moderation |
| `apps/admin` | Admin dashboard: mandis, crops and prices, Kisan Board notices, marketplace ad approval, community moderation and farmer accounts |
| `ml/` | v4 notebook, reports and manifest tooling. v5 (not_a_leaf class, calibration, field test set) not started |
| `content/` | Draft entries for all 13 model classes (English + Urdu), **not expert-reviewed** |

## Run the frontend

```bash
corepack enable        # or: npm i -g pnpm
pnpm install
pnpm dev               # web http://localhost:5173 and API http://localhost:4000
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

### Connect the web app to the API (optional)
```bash
cp apps/api/.env.example apps/api/.env          # then adjust if needed
echo "VITE_API_BASE_URL=http://localhost:4000" > apps/web/.env.local
pnpm dev
```
Without `VITE_API_BASE_URL` (development only) the app has no server: the mandi screen says that no prices are available yet. Production builds call the API on their own address (`/api`).

## Admin dashboard (manual mandi prices)

An operator signs in at `/admin/` on the API and types in mandi prices; farmers see them in the app. Setup, deployment and security notes: [`docs/ADMIN_AND_API.md`](docs/ADMIN_AND_API.md).

## Kisan Community

Farmers share short posts (text and up to three photos) about their fields: a topic (my field, pest or disease, weather,
harvest, question, tip), an optional crop and their district. Others like and comment. It uses the same phone + password
account as the marketplace; reading needs no account.

- Posts appear at once (no approval). Any signed-in farmer can report a post; with 3 reports from different farmers it is
  hidden until the admin keeps or deletes it (admin dashboard > Community). Blocked farmers' posts and comments are hidden.
- Photos are shrunk and stripped of EXIF/GPS on the phone and again on the server. The phone number is never shown.
- The feed and opened posts are saved on the phone, so they can be read offline. Posting, liking and commenting need a connection.
- Deleting the account deletes the farmer's posts, photos and comments.

## Future work

- **SMS verification for marketplace accounts.** Farmers sign up with a phone number and a password; the number is not
  checked by SMS yet. Adding a one-time SMS code (needs a paid SMS provider) would prove the number belongs to the farmer,
  and would let farmers reset a forgotten password themselves. Until then the admin can give a farmer a new password from
  the Farmers page, after calling the account's number.
- Pesticides in the marketplace (left out on purpose: they need registration checks and safety rules first).

## Deployment

The frontend deploys to Vercel from GitHub Actions: PRs get a preview URL, merges to `main` go to production. Setup: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

## Repository layout

```
apps/web        Farmer PWA (Vite + React + TypeScript + Tailwind)
apps/api        Node.js API (Express + MongoDB)
apps/admin      Admin dashboard (React + Vite; served by the API at /admin/)
packages/shared Types, constants and pure logic shared by web and api
content/        Knowledge base (JSON, English + Urdu) and crop calendars
ml/             Training, evaluation and export (Python)
docs/           ADRs, test checklists
```
