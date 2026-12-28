# Deploying Agrixore (Vercel + GitHub Actions)

One Vercel project (`agrixore-web`) serves everything from one address:

| Path | What | Built from |
|---|---|---|
| `/` | Farmer app (PWA) | `apps/web` |
| `/admin/` | Admin dashboard | `apps/admin` |
| `/api/*` | The API, as one Node.js function (region `bom1`, Mumbai) | `apps/api/src/vercel.ts` |

`scripts/build-vercel.mjs` (the build command in `vercel.json`) builds all three and writes them in Vercel's Build Output API layout (`.vercel/output`). The farmer app calls the API on its own address, so no `VITE_API_BASE_URL` and no CORS setup are needed.

`.github/workflows/deploy-web.yml` deploys it:

| Event | Result |
|---|---|
| Pull request touching app files | Preview deployment, URL posted as a PR comment |
| Push / merge to `main` touching app files | Production deployment |

App files = `apps/web`, `apps/admin`, `apps/api`, `packages/shared`, `content`, `scripts/build-vercel.mjs`, lockfile/workspace config, `vercel.json`. ML-only or docs-only changes do not deploy.
Every run first executes lint, typecheck, tests and `content:validate`. If they fail, nothing is deployed. The workflow can also be started by hand: GitHub > Actions > *Deploy (Vercel)* > *Run workflow*.

## The API's settings (Vercel > Project > Settings > Environment Variables)

Until these are set the site works, but every `/api` request answers `503 NOT_CONFIGURED` ("not set up yet"): the farmer app shows its saved data and the dashboard cannot sign in.

| Variable | Value |
|---|---|
| `MONGODB_URI` | The MongoDB Atlas connection string (database user + password). |
| `JWT_SECRET` | 32+ random characters: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. Turns on the dashboard and the marketplace. |
| `CORS_ORIGINS` | `https://agrixore-web.vercel.app` (comma-separated for more; no trailing slash). Only needed for browsers on *other* addresses. |

Set them for **Production** (and Preview, if previews should have a working API). `NODE_ENV` is not needed: the function always runs with production rules (secure cookie, database required, no development admin).

**Variables reach the function only in a new deployment.** After adding or changing them, redeploy: GitHub > Actions > *Deploy (Vercel)* > *Run workflow* on `main` (or Vercel > Deployments > Redeploy).

### MongoDB Atlas

- **Network Access:** Vercel functions have no fixed IP address, so allow access from anywhere (`0.0.0.0/0`). The database user's password protects it.
- **First admin:** on a computer, put the Atlas string in `apps/api/.env` (`MONGODB_URI=...`) and run `pnpm --filter @agrixore/api admin:create`. Then sign in at `https://agrixore-web.vercel.app/admin/`.
- On its first start the API adds the default crops and the AMIS Punjab prices that ship with the code (see `apps/api/src/modules/mandi/bundled.ts`). It never overwrites anything an admin saved.

### Check after deploying

```bash
curl https://agrixore-web.vercel.app/api/v1/health/ready      # {"data":{"status":"ready",...}}
curl https://agrixore-web.vercel.app/api/v1/mandi/prices/latest
```

## One-time project setup (already done for `agrixore-web`)

1. **Create the Vercel project** (Vercel dashboard > Add New > Project > import `AnasRaxa/Agrixore`).
   - Framework Preset: **Other**
   - Root Directory: leave **empty** (repo root). The build needs every workspace.
   - Build settings are read from `vercel.json`; no need to fill them in.
2. **Turn off Vercel's own Git deploys** so a push does not deploy twice: Project > Settings > Git > *Ignored Build Step* > `exit 0` (or disconnect the Git repository). GitHub Actions is the only deployer.
3. **Get the IDs.** Locally run `npx vercel link` in the repo root, then read `.vercel/project.json` (`orgId`, `projectId`). Do not commit `.vercel/`.
4. **Create a token:** Vercel > Account Settings > Tokens.
5. **Add three GitHub secrets** (repo > Settings > Secrets and variables > Actions):
   `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`.

## Notes

- Routing lives in `scripts/build-vercel.mjs` (written to `.vercel/output/config.json`): `/api/*` goes to the function; unknown paths under `/admin/` open the dashboard; every other unknown path opens the farmer app (React Router `BrowserRouter`). `sw.js`, `index.html` and the dashboard are never cached; hashed `assets/` files are cached as immutable.
- The farmer app's service worker never answers `/admin/` or `/api/` navigations, so the dashboard opens even on a phone that has the farmer app installed.
- The function keeps its MongoDB connection between requests while it stays warm. The first request after a quiet spell is slower (cold start); the farmer app keeps working from its saved copy meanwhile.
- Rate limits are counted per running function instance, so they are looser than on a single server.
- The PWA uses `registerType: 'prompt'`, so returning users see the update prompt after a new deploy.
- Recommended: protect `main` and require the `CI` and `Deploy (Vercel) / check` checks before merging.
- Try the build locally: `node scripts/build-vercel.mjs` (output in `.vercel/output`).
