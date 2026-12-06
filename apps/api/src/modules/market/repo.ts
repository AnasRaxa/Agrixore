import type { AdCategory, AdKind, AdPriceUnit, ReportReason } from '@agrixore/shared';

export interface FarmerRecord {
  id: string;
  /** Normalized, for example +923001234567. Unique. */
  phone: string;
  name: string;
  districtId: string;
  passwordHash: string;
  blocked: boolean;
  /** Raised on a password reset or block, which ends every older sign-in. */
  sessionVersion: number;
  createdAt: Date;
  lastLoginAt: Date | null;
}

export interface ReportRecord { farmerId: string; reason: ReportReason; note?: string; at: Date }

/** Stored states. "expired" is not stored: it is a live ad whose expiresAt has passed. */
export type StoredAdStatus = 'pending' | 'live' | 'rejected' | 'closed';

export interface AdRecord {
  id: string;
  sellerId: string;
  category: AdCategory;
  kind: AdKind;
  title: string;
  description: string;
  price: number;
  priceUnit: AdPriceUnit;
  negotiable: boolean;
  districtId: string;
  place?: string;
  whatsapp: boolean;
  photoIds: string[];
  status: StoredAdStatus;
  rejectReason?: string;
  reports: ReportRecord[];
  /** Hidden from farmers after too many reports, until the admin decides. */
  hidden: boolean;
  createdAt: Date;
  updatedAt: Date;
  postedAt: Date | null;
  expiresAt: Date | null;
}

/** Fields an update may change. null removes an optional field. */
export type AdPatch = Partial<Omit<AdRecord, 'id' | 'sellerId' | 'createdAt' | 'place' | 'rejectReason'>> & { place?: string | null; rejectReason?: string | null };
export type FarmerPatch = Partial<Pick<FarmerRecord, 'name' | 'districtId' | 'passwordHash' | 'blocked' | 'sessionVersion' | 'lastLoginAt'>>;

export interface AdFilter {
  sellerId?: string;
  status?: StoredAdStatus;
  /** Only ads farmers may see at this moment: live, not expired, not hidden. Newest (most recently approved or renewed) first. */
  visibleAt?: Date;
  /** Only ads with at least one report. */
  reported?: boolean;
}

/** Most ads sent to phones at once. */
export const MAX_PUBLIC_ADS = 300;

export interface MarketRepo {
  /** null when the phone number already has an account. */
  createFarmer(f: Omit<FarmerRecord, 'id'>): Promise<FarmerRecord | null>;
  farmerByPhone(phone: string): Promise<FarmerRecord | null>;
  farmerById(id: string): Promise<FarmerRecord | null>;
  farmersByIds(ids: string[]): Promise<FarmerRecord[]>;
  /** Newest first. */
  listFarmers(): Promise<FarmerRecord[]>;
  updateFarmer(id: string, patch: FarmerPatch): Promise<FarmerRecord | null>;
  deleteFarmer(id: string): Promise<boolean>;

  createAd(a: Omit<AdRecord, 'id'>): Promise<AdRecord>;
  adById(id: string): Promise<AdRecord | null>;
  updateAd(id: string, patch: AdPatch): Promise<AdRecord | null>;
  deleteAd(id: string): Promise<boolean>;
  /** With visibleAt: by expiresAt, newest first, at most `limit`. Otherwise by updatedAt, newest first. */
  listAds(filter: AdFilter, limit?: number): Promise<AdRecord[]>;
  /** Ads waiting for the admin or live (including expired ones). */
  countOpenAds(sellerId: string): Promise<number>;

  savePhoto(id: string, ownerId: string, data: Buffer, at: Date): Promise<void>;
  photo(id: string): Promise<Buffer | null>;
  deletePhotos(ids: string[]): Promise<void>;
}
