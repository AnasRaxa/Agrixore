import Dexie, { type EntityTable } from 'dexie';
import type { AdContactDto, AdDto, CommodityDto, CropChoice, FarmerAccountDto, MarketDto, MyAdDto, NoticeDto, PostDetailDto, PostDto, Prediction, ScanState } from '@agrixor/shared';
import type { Forecast } from '../features/weather/types';
import type { PriceRow } from '../features/mandi/types';
import type { CropCheck } from '../ml/cropCheck';

export interface SettingRecord { key: string; value: unknown }

export interface ScanRecord {
  id: string;
  createdAt: number;
  crop: CropChoice;
  topClassId: string;
  confidence: number;
  state: ScanState;
  predictions: Prediction[];
  modelVersion: string;
  engine: 'onnx' | 'demo';
  /** Model had no field validation when this scan was made. Shown as a notice on the result. */
  experimental?: boolean;
  /**
   * What the crop check found (models with a crop head). `crop` is the crop whose diseases were used,
   * `cropCheck.chosen` the one the farmer picked. Optional fields only: no schema or index change.
   */
  cropCheck?: CropCheck;
  /** Raw disease logits, so the result can be shown for the farmer's own crop choice without re-running the model. */
  logits?: number[];
  /** The top class is one that field-photo tests found weak: the result shows a caution. */
  caution?: boolean;
  thumbnail: Blob;
  image: Blob;
}

export interface WeatherCacheRecord { locationKey: string; data: Forecast; fetchedAt: number }
export interface PriceCacheRecord {
  queryKey: string;
  rows: PriceRow[];
  fetchedAt: number;
  /** Crops and mandis from the server (names in both languages). Optional fields only: no schema or index change. */
  commodities?: CommodityDto[];
  markets?: MarketDto[];
}

/** Kisan Board notices as last downloaded. Ranked on the phone, so the farmer's location never leaves it. */
export interface NoticeCacheRecord {
  key: string;
  notices: NoticeDto[];
  fetchedAt: number;
  /** publishedAt of the newest notice the farmer has seen on the Board ("New" badges are newer than this). */
  seenAt?: string;
}

/** The marketplace sign-in on this phone. The token is only sent to the Agrixor API. */
export interface AccountRecord { key: 'me'; token: string; account: FarmerAccountDto; savedAt: number }

/**
 * Marketplace data as last downloaded, so it can be read offline. Keys: 'ads' (every live ad), 'mine' (the signed-in
 * seller's own ads), 'contacts' (numbers this buyer already opened, by ad id).
 */
export interface MarketCacheRecord {
  key: 'ads' | 'mine' | 'contacts';
  ads?: AdDto[];
  mine?: MyAdDto[];
  contacts?: Record<string, AdContactDto>;
  fetchedAt: number;
}

/**
 * Kisan Community posts as last downloaded, so they can be read offline. Keys: 'feed' (newest posts), and
 * 'post:<id>' (one post with its comments, as last opened).
 */
export interface CommunityCacheRecord {
  key: string;
  posts?: PostDto[];
  detail?: PostDetailDto;
  fetchedAt: number;
}

export interface PriceTarget {
  id: string;
  commodityId: string;
  district: string;
  target: number;
  direction: 'above' | 'below';
  active: boolean;
}

export interface FieldRecord {
  id: string;
  name: string;
  crop: string;
  /** YYYY-MM-DD */
  sownOn: string;
  area: number;
  unit: 'acre' | 'kanal';
}

class AgrixorDB extends Dexie {
  settings!: EntityTable<SettingRecord, 'key'>;
  scans!: EntityTable<ScanRecord, 'id'>;
  weatherCache!: EntityTable<WeatherCacheRecord, 'locationKey'>;
  priceCache!: EntityTable<PriceCacheRecord, 'queryKey'>;
  priceTargets!: EntityTable<PriceTarget, 'id'>;
  noticeCache!: EntityTable<NoticeCacheRecord, 'key'>;
  account!: EntityTable<AccountRecord, 'key'>;
  marketCache!: EntityTable<MarketCacheRecord, 'key'>;
  communityCache!: EntityTable<CommunityCacheRecord, 'key'>;

  fields!: EntityTable<FieldRecord, 'id'>;

  constructor() {
    // Old spelling kept on purpose: renaming the database would lose farmers' saved data.
    super('agrixore');
    // Always bump the version and add a migration when the schema changes. Never edit an old version.
    this.version(1).stores({
      settings: 'key',
      scans: 'id, createdAt, crop',
      weatherCache: 'locationKey',
      priceCache: 'queryKey',
      priceTargets: 'id, commodityId',
    });
    // v2: Kisan Board notices. A new table only, so existing data needs no migration.
    this.version(2).stores({ noticeCache: 'key' });
    // v3: marketplace sign-in and cached ads. New tables only, so existing data needs no migration.
    this.version(3).stores({ account: 'key', marketCache: 'key' });
    // v4: Kisan Community posts. A new table only, so existing data needs no migration.
    this.version(4).stores({ communityCache: 'key' });
    // v5: the farmer's own fields. A new table only.
    this.version(5).stores({ fields: 'id' });
  }
}

export const db = new AgrixorDB();
