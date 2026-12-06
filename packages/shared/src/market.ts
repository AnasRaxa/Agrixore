/**
 * Marketplace: farmers post ads for seeds, fertiliser, tools and machinery, for sale or rent.
 * Every ad is checked by the admin before farmers see it. Pesticides are not allowed in this version.
 */

export const AD_CATEGORIES = ['seeds', 'fertiliser', 'tools', 'machinery'] as const;
export type AdCategory = (typeof AD_CATEGORIES)[number];

export const AD_KINDS = ['sale', 'rent'] as const;
export type AdKind = (typeof AD_KINDS)[number];

/** What the price is for. Sale and rent use different units. */
export const AD_PRICE_UNITS = { sale: ['each', 'bag', 'kg', '40kg'], rent: ['day', 'hour', 'acre'] } as const;
export const ALL_AD_PRICE_UNITS = [...AD_PRICE_UNITS.sale, ...AD_PRICE_UNITS.rent] as const;
export type AdPriceUnit = (typeof ALL_AD_PRICE_UNITS)[number];

export const isUnitForKind = (kind: AdKind, unit: string): boolean => (AD_PRICE_UNITS[kind] as readonly string[]).includes(unit);

export const AD_LIMITS = {
  title: 80,
  description: 1000,
  place: 60,
  name: 50,
  maxPhotos: 3,
  /** Largest photo the server accepts. The app shrinks photos well below this before sending. */
  photoBytes: 400_000,
  /** Longest side of a photo, in pixels. */
  photoSide: 2000,
  maxPrice: 100_000_000,
  /** An approved ad is shown for this many days; the seller can renew it. */
  liveDays: 30,
  /** Ads a farmer can have waiting or live at the same time. */
  openAdsPerFarmer: 10,
  passwordMin: 8,
  passwordMax: 72,
  rejectReason: 200,
  reportNote: 300,
} as const;

/** An ad with this many reports is hidden until the admin looks at it. */
export const AUTO_HIDE_REPORTS = 3;

export const REPORT_REASONS = ['scam', 'not_allowed', 'wrong_info', 'sold', 'offensive', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/**
 * pending: waiting for the admin. live: shown to farmers. rejected: the admin said no (with a reason).
 * closed: the seller marked it sold or finished. expired: was live, but its days are over (the seller can renew it).
 */
export type AdStatus = 'pending' | 'live' | 'rejected' | 'closed' | 'expired';

/** What the seller writes. */
export interface AdInput {
  category: AdCategory;
  kind: AdKind;
  title: string;
  description: string;
  /** Whole rupees. */
  price: number;
  priceUnit: AdPriceUnit;
  negotiable: boolean;
  districtId: string;
  /** Village or area, optional. */
  place?: string;
  /** The seller also takes WhatsApp messages on the same number. */
  whatsapp: boolean;
}

/** An ad as every farmer sees it. The phone number is not included: it is fetched only when a buyer taps "Show number". */
export interface AdDto extends AdInput {
  id: string;
  photoIds: string[];
  sellerName: string;
  /** When it was first approved. */
  postedAt: string;
  expiresAt: string;
}

/** An ad as its seller sees it. */
export interface MyAdDto extends Omit<AdDto, 'postedAt' | 'expiresAt' | 'sellerName'> {
  status: AdStatus;
  postedAt: string | null;
  expiresAt: string | null;
  rejectReason?: string;
  /** Hidden because several farmers reported it; the admin will check it. */
  hiddenForReview: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdReportDto { reason: ReportReason; note?: string; at: string }

export interface AdminAdDto extends MyAdDto {
  sellerId: string;
  sellerName: string;
  sellerPhone: string;
  sellerBlocked: boolean;
  reports: AdReportDto[];
}

export interface AdContactDto { phone: string; whatsapp: boolean }

export interface FarmerAccountDto { id: string; phone: string; name: string; districtId: string; createdAt: string }
export interface SignUpInput { phone: string; password: string; name: string; districtId: string }
export interface SignInInput { phone: string; password: string }
export interface SessionDto { token: string; account: FarmerAccountDto }

export interface AdminFarmerDto extends FarmerAccountDto { blocked: boolean; openAds: number; lastLoginAt: string | null }

/**
 * A Pakistani mobile number in one form: +923001234567. Accepts 03001234567, 0300-1234567, 923001234567,
 * +92 300 1234567 and 00923001234567. Returns null for anything that is not a mobile number.
 */
export function normalizePakPhone(input: string): string | null {
  let d = input.replace(/[\s\-().]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  if (d.startsWith('0092')) d = d.slice(4);
  else if (d.startsWith('92')) d = d.slice(2);
  else if (d.startsWith('0')) d = d.slice(1);
  return /^3\d{9}$/.test(d) ? `+92${d}` : null;
}

/** +923001234567 → 0300 1234567, the way farmers write it. */
export const formatPakPhone = (phone: string): string => (/^\+923\d{9}$/.test(phone) ? `0${phone.slice(3, 6)} ${phone.slice(6)}` : phone);

/** wa.me link for a normalized number. */
export const whatsappUrl = (phone: string): string => `https://wa.me/${phone.replace(/^\+/, '')}`;
