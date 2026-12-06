import { formatPakPhone, type AdCategory, type AdKind, type AdminAdDto, type AdPriceUnit, type AdStatus, type ReportReason } from '@agrixore/shared';
import type { AdView } from '../api';
import { formatPkr } from './format';

export const CATEGORY_LABEL: Record<AdCategory, string> = { seeds: 'Seeds', fertiliser: 'Fertiliser', tools: 'Tools', machinery: 'Machinery' };
export const KIND_LABEL: Record<AdKind, string> = { sale: 'For sale', rent: 'For rent' };
export const UNIT_LABEL: Record<AdPriceUnit, string> = { each: 'each', bag: 'per bag', kg: 'per kg', '40kg': 'per 40 kg', day: 'per day', hour: 'per hour', acre: 'per acre' };
export const REASON_LABEL: Record<ReportReason, string> = {
  scam: 'Looks like a scam', not_allowed: 'Not allowed (pesticide, medicine…)', wrong_info: 'Wrong price or details', sold: 'Already sold', offensive: 'Rude or offensive', other: 'Other',
};
export const VIEW_LABEL: Record<AdView, string> = { pending: 'Waiting for approval', reported: 'Reported', live: 'Live', rejected: 'Rejected', closed: 'Closed', all: 'All ads' };
export const STATUS_LABEL: Record<AdStatus, string> = { pending: 'Waiting', live: 'Live', rejected: 'Rejected', closed: 'Closed', expired: 'Expired' };

/** Short reasons the admin can pick, so sellers get a clear answer. They can be edited before sending. */
export const QUICK_REJECT_REASONS = [
  'Please add a clear photo of the item.',
  'Pesticides and medicines are not allowed in the marketplace.',
  'The price or details are not clear. Please write them again.',
  'This item does not belong in the marketplace.',
];

/** "Rs 5,000 per day · negotiable" */
export const priceLabel = (ad: Pick<AdminAdDto, 'price' | 'priceUnit' | 'negotiable'>): string =>
  `Rs ${formatPkr(ad.price)} ${UNIT_LABEL[ad.priceUnit]}${ad.negotiable ? ' · negotiable' : ''}`;

export const sellerLabel = (ad: Pick<AdminAdDto, 'sellerName' | 'sellerPhone'>): string => (ad.sellerPhone ? `${ad.sellerName} · ${formatPakPhone(ad.sellerPhone)}` : ad.sellerName);

/** Farmers matching a search on name or phone (typed as 0300…, +92300… or part of it). */
export function matchesFarmer(f: { name: string; phone: string }, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const digits = q.replace(/\D/g, '');
  const local = f.phone.replace(/^\+92/, '0');
  return f.name.toLowerCase().includes(q) || (digits.length >= 3 && (f.phone.includes(digits) || local.includes(digits)));
}
