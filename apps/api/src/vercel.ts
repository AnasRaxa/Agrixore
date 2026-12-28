import type { IncomingMessage, ServerResponse } from 'node:http';
import { pino } from 'pino';
import { loadConfig } from './config/env';
import { createRuntime } from './runtime';

/**
 * Entry point of the Vercel function that serves /api/* (bundled by scripts/build-vercel.mjs).
 * The app is built once per warm instance and reused, so the MongoDB connection is reused too.
 * Until the environment variables are set in Vercel, every request gets a clear 503 instead of a crash.
 */
type Handler = (req: IncomingMessage, res: ServerResponse) => void;

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info', redact: ['req.headers.authorization', 'req.headers.cookie'] });
let ready: Promise<Handler> | null = null;

function sendError(res: ServerResponse, status: number, code: string, message: string): void {
  if (res.headersSent) return;
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({ error: { code, message } }));
}

async function start(): Promise<Handler> {
  let config;
  try {
    // Always production rules here (secure cookies, database required), also on preview deployments.
    config = loadConfig({ ...process.env, NODE_ENV: 'production' });
  } catch (err) {
    // The message names the missing or invalid variables, never their values.
    logger.error({ err }, 'The API is not configured yet');
    return (_req, res) => sendError(res, 503, 'NOT_CONFIGURED', 'The server is not set up yet. Please try again later.');
  }
  const app = await createRuntime(config, logger);
  return (req, res) => {
    app(req, res);
  };
}

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  ready ??= start().catch((err: unknown) => {
    // Try again on the next request (for example after the database was briefly unreachable).
    ready = null;
    throw err;
  });
  ready.then(
    (run) => run(req, res),
    (err: unknown) => {
      logger.error({ err }, 'The API failed to start');
      sendError(res, 503, 'UNAVAILABLE', 'The server is not available right now. Please try again soon.');
    },
  );
}
