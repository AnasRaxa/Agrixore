// Builds everything the Vercel project serves, in Vercel's Build Output API (v3) layout under .vercel/output:
//   /         the farmer app (apps/web/dist)
//   /admin/   the admin dashboard (apps/admin/dist)
//   /api/*    the API, as one Node.js function (apps/api/dist-vercel/index.cjs)
// Run by Vercel as the build command (vercel.json). Runs locally too: node scripts/build-vercel.mjs
import { execSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const run = (cmd) => execSync(cmd, { cwd: root, stdio: 'inherit' });

run('pnpm --filter @agrixore/web build');
run('pnpm --filter @agrixore/admin build');
run('pnpm --filter @agrixore/api build:vercel');

const out = join(root, '.vercel', 'output');
rmSync(out, { recursive: true, force: true });

// Static files: the farmer app at the root, the dashboard under /admin/.
const staticDir = join(out, 'static');
cpSync(join(root, 'apps/web/dist'), staticDir, { recursive: true });
cpSync(join(root, 'apps/admin/dist'), join(staticDir, 'admin'), { recursive: true });

// The API function. The bundle has every dependency inside, so it needs no node_modules.
const fn = join(out, 'functions', 'api.func');
mkdirSync(fn, { recursive: true });
copyFileSync(join(root, 'apps/api/dist-vercel/index.cjs'), join(fn, 'index.cjs'));
writeFileSync(
  join(fn, '.vc-config.json'),
  JSON.stringify(
    {
      runtime: 'nodejs22.x',
      handler: 'index.cjs',
      launcherType: 'Nodejs',
      // Express reads the request body itself.
      shouldAddHelpers: false,
      maxDuration: 30,
      // Mumbai: the closest Vercel region to Pakistan.
      regions: ['bom1'],
    },
    null,
    2,
  ),
);

const noCache = { 'Cache-Control': 'public, max-age=0, must-revalidate' };
const immutable = { 'Cache-Control': 'public, max-age=31536000, immutable' };
const config = {
  version: 3,
  routes: [
    // Headers for every response (the API adds its own security headers too).
    { src: '/(.*)', headers: { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' }, continue: true },
    { src: '/sw\\.js', headers: { ...noCache, 'Service-Worker-Allowed': '/' }, continue: true },
    { src: '/(index\\.html|manifest\\.webmanifest)', headers: noCache, continue: true },
    { src: '/admin(/.*)?', headers: noCache, continue: true },
    { src: '/(admin/)?assets/(.*)', headers: immutable, continue: true },
    // The API.
    { src: '^/api(/.*)?$', dest: '/api' },
    { src: '^/admin$', status: 308, headers: { Location: '/admin/' } },
    { handle: 'filesystem' },
    // Single-page apps: unknown paths open the dashboard or the farmer app.
    { src: '^/admin/(.*)$', dest: '/admin/index.html' },
    { src: '/(.*)', dest: '/index.html' },
  ],
};
writeFileSync(join(out, 'config.json'), JSON.stringify(config, null, 2));

if (!existsSync(join(staticDir, 'index.html')) || !existsSync(join(staticDir, 'admin', 'index.html'))) {
  throw new Error('Build output is missing index.html');
}
console.log(`Vercel build output written to ${out}`);
