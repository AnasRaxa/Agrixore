import { accountRepo } from '../../db/market';
import { apiBase } from '../../lib/apiBase';

export interface FieldProblem { path: string; message: string }

/** A failed marketplace request. `code` is the server's error code, or NETWORK / NO_SERVER. */
export class MarketError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly details: FieldProblem[] = [],
  ) {
    super(code);
  }
}

export const photoUrl = (id: string): string => `${apiBase() ?? ''}/api/v1/market/photos/${encodeURIComponent(id)}`;

/** The farmer-facing API modules that take a farmer sign-in. */
export type FarmerModule = 'market' | 'community';

/** Calls /api/v1/<module> and returns the `data` of the reply. */
export async function farmerCall<T>(module: FarmerModule, method: string, path: string, opts: { token?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const api = apiBase();
  if (api === null) throw new MarketError(0, 'NO_SERVER');
  let res: Response;
  try {
    res = await fetch(`${api}/api/v1/${module}${path}`, {
      method,
      signal: opts.signal,
      headers: { ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}) },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new MarketError(0, 'NETWORK');
  }
  const json: unknown = await res.json().catch(() => null);
  const body = (json ?? {}) as { data?: T; error?: { code?: string; details?: FieldProblem[] } };
  if (!res.ok) throw new MarketError(res.status, body.error?.code ?? (res.status === 413 ? 'TOO_LARGE' : 'UNKNOWN'), body.error?.details ?? []);
  return body.data as T;
}

/** Calls /api/v1/market and returns the `data` of the reply. */
export const marketCall = <T>(method: string, path: string, opts: { token?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> => farmerCall<T>('market', method, path, opts);

/** A call as the signed-in farmer. An expired or ended sign-in is forgotten, so the app asks to sign in again. */
export async function signedInCall<T>(module: FarmerModule, method: string, path: string, body?: unknown): Promise<T> {
  const rec = await accountRepo.get();
  if (!rec) throw new MarketError(401, 'UNAUTHORIZED');
  try {
    return await farmerCall<T>(module, method, path, { token: rec.token, body });
  } catch (e) {
    if (e instanceof MarketError && e.status === 401 && e.code === 'UNAUTHORIZED') await accountRepo.clear();
    throw e;
  }
}

/** A marketplace call as the signed-in farmer. */
export const sellerCall = <T>(method: string, path: string, body?: unknown): Promise<T> => signedInCall<T>('market', method, path, body);

/** The i18n key for a failed request. */
export function errorKey(e: unknown): string {
  if (!(e instanceof MarketError)) return 'market.errors.generic';
  const byCode: Record<string, string> = {
    NETWORK: 'market.errors.network', NO_SERVER: 'market.errors.network', RATE_LIMITED: 'market.errors.rateLimited', PHONE_TAKEN: 'market.errors.phoneTaken',
    INVALID_CREDENTIALS: 'market.errors.credentials', ACCOUNT_BLOCKED: 'market.errors.blocked', TOO_MANY_ADS: 'market.errors.tooManyAds',
    NOT_FOUND: 'market.errors.notFound', UNAUTHORIZED: 'market.errors.signedOut', TOO_LARGE: 'market.errors.photo',
  };
  if (e.code === 'VALIDATION_ERROR') return e.details.some((d) => /photos/i.test(d.path)) ? 'market.errors.photo' : 'market.errors.check';
  return byCode[e.code] ?? 'market.errors.generic';
}
