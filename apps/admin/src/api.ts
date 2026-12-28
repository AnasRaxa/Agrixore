import type { AdminAdDto, AdminFarmerDto, AdminPostDto, AdminCommodityDto, AdminMarketDto, AdminNoticeDto, AdminPriceDto, AdminProfile, CommodityInput, MarketInput, NoticeInput, PriceInput, PriceSummary } from '@agrixore/shared';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Array<{ path: string; message: string }>,
  ) {
    super(message);
  }
}

interface Envelope<T, M> { data: T; meta: M }
interface Meta { page?: number; pageSize?: number; total?: number }

async function call<T, M = undefined>(method: string, path: string, body?: unknown): Promise<Envelope<T, M>> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Could not reach the server. Check your internet connection and try again.');
  }
  const json = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string; details?: ApiError['details'] } } | null;
  if (!res.ok) throw new ApiError(res.status, json?.error?.code ?? 'UNKNOWN', json?.error?.message ?? 'Something went wrong. Please try again.', json?.error?.details);
  return json as unknown as Envelope<T, M>;
}

export interface PriceQuery { commodity?: string; district?: string; market?: string; from?: string; to?: string; page?: number; limit?: number }
const qs = (q: PriceQuery) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const api = {
  me: () => call<AdminProfile>('GET', '/admin/auth/me').then((r) => r.data),
  login: (email: string, password: string) => call<AdminProfile>('POST', '/admin/auth/login', { email, password }).then((r) => r.data),
  logout: () => call<{ ok: true }>('POST', '/admin/auth/logout').then(() => undefined),
  summary: () => call<PriceSummary>('GET', '/admin/summary').then((r) => r.data),
  prices: (q: PriceQuery) => call<AdminPriceDto[], Meta>('GET', `/admin/prices${qs(q)}`).then((r) => ({ items: r.data, total: r.meta.total ?? r.data.length })),
  savePrices: (batch: { prices: PriceInput[] }) => call<AdminPriceDto[]>('PUT', '/admin/prices', batch).then((r) => r.data),
  deletePrice: (id: string) => call<{ ok: true }>('DELETE', `/admin/prices/${id}`).then(() => undefined),
  commodities: () => call<AdminCommodityDto[]>('GET', '/admin/commodities').then((r) => r.data),
  createCommodity: (c: CommodityInput) => call<AdminCommodityDto>('POST', '/admin/commodities', c).then((r) => r.data),
  updateCommodity: (id: string, c: CommodityInput) => call<AdminCommodityDto>('PUT', `/admin/commodities/${encodeURIComponent(id)}`, c).then((r) => r.data),
  deleteCommodity: (id: string) => call<{ ok: true }>('DELETE', `/admin/commodities/${encodeURIComponent(id)}`).then(() => undefined),
  markets: () => call<AdminMarketDto[]>('GET', '/admin/markets').then((r) => r.data),
  createMarket: (m: MarketInput) => call<AdminMarketDto>('POST', '/admin/markets', m).then((r) => r.data),
  updateMarket: (id: string, m: MarketInput) => call<AdminMarketDto>('PUT', `/admin/markets/${encodeURIComponent(id)}`, m).then((r) => r.data),
  deleteMarket: (id: string) => call<{ ok: true }>('DELETE', `/admin/markets/${encodeURIComponent(id)}`).then(() => undefined),
  notices: () => call<AdminNoticeDto[]>('GET', '/admin/notices').then((r) => r.data),
  createNotice: (n: NoticeInput) => call<AdminNoticeDto>('POST', '/admin/notices', n).then((r) => r.data),
  updateNotice: (id: string, n: NoticeInput) => call<AdminNoticeDto>('PUT', `/admin/notices/${encodeURIComponent(id)}`, n).then((r) => r.data),
  deleteNotice: (id: string) => call<{ ok: true }>('DELETE', `/admin/notices/${encodeURIComponent(id)}`).then(() => undefined),
  marketAds: (view: AdView) => call<AdminAdDto[]>('GET', `/admin/market/ads?view=${view}`).then((r) => r.data),
  approveAd: (id: string) => call<{ ok: true }>('POST', `/admin/market/ads/${encodeURIComponent(id)}/approve`).then(() => undefined),
  rejectAd: (id: string, reason: string) => call<{ ok: true }>('POST', `/admin/market/ads/${encodeURIComponent(id)}/reject`, { reason }).then(() => undefined),
  deleteAd: (id: string) => call<{ ok: true }>('DELETE', `/admin/market/ads/${encodeURIComponent(id)}`).then(() => undefined),
  farmers: () => call<AdminFarmerDto[]>('GET', '/admin/market/farmers').then((r) => r.data),
  blockFarmer: (id: string, blocked: boolean) => call<{ ok: true }>('POST', `/admin/market/farmers/${encodeURIComponent(id)}/block`, { blocked }).then(() => undefined),
  communityPosts: (view: PostView) => call<AdminPostDto[]>('GET', `/admin/community/posts?view=${view}`).then((r) => r.data),
  hidePost: (id: string, hidden: boolean) => call<{ ok: true }>('POST', `/admin/community/posts/${encodeURIComponent(id)}/hide`, { hidden }).then(() => undefined),
  deletePost: (id: string) => call<{ ok: true }>('DELETE', `/admin/community/posts/${encodeURIComponent(id)}`).then(() => undefined),
  resetFarmerPassword: (id: string) => call<{ password: string }>('POST', `/admin/market/farmers/${encodeURIComponent(id)}/reset-password`).then((r) => r.data),
};

export const AD_VIEWS = ['pending', 'reported', 'live', 'rejected', 'closed', 'all'] as const;
export type AdView = (typeof AD_VIEWS)[number];
export const POST_VIEWS = ['reported', 'hidden', 'all'] as const;
export type PostView = (typeof POST_VIEWS)[number];
/** Ad photos are served by the same server as the dashboard. */
export const photoUrl = (id: string) => `/api/v1/market/photos/${encodeURIComponent(id)}`;
