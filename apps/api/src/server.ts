import { fileURLToPath } from 'node:url';
import { pino } from 'pino';
import { loadConfig } from './config/env';
import { disconnectMongo } from './db/connect';
import { createRuntime } from './runtime';

// Long-running server (local development, or any host that runs `node dist/server.js`).
// On Vercel the same app runs as a function instead: see vercel.ts.
const config = loadConfig();
const logger = pino({ level: config.logLevel, redact: ['req.headers.authorization', 'req.headers.cookie'] });

// By default the API also serves the built admin dashboard (apps/admin/dist) when it exists.
const adminStaticDir = config.adminStaticDir ?? fileURLToPath(new URL('../../admin/dist', import.meta.url));
const app = await createRuntime({ ...config, adminStaticDir }, logger);

const server = app.listen(config.port, () => {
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
