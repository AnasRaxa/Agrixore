import { MANDI_UNIT, per100kgToPerMaund, type Lang2, type MandiPriceDto } from '@agrixore/shared';
import type { MandiCatalogRepo } from '../admin/priceRepo';
import type { MandiImportRepo } from './repo';

/**
 * Real wholesale prices published by AMIS Punjab (Agriculture Marketing Information Service, Government of Punjab),
 * copied by hand on 2026-12-29 from the AMIS figures that saabkuch.pk republishes (amis.pk itself did not respond).
 *
 * - The figures below are exactly as published, in rupees per 100 kg. They are stored per maund (40 kg), the unit
 *   every crop in the app uses, with `per100kgToPerMaund` (rounded to whole rupees).
 * - AMIS publishes one average rate per crop and district (sometimes of several markets), no lowest or highest
 *   price, so min = modal = max and the app shows a single rate.
 * - Each row keeps its own market date: some crops had no newer rate than the date shown.
 *
 * These rows are added once (missing ones only) and never overwrite anything. Newer prices come from the admin
 * dashboard.
 */
export const AMIS_SOURCE = 'AMIS Punjab (via saabkuch.pk)';

/** Crops AMIS lists that the default catalog does not have (rice is published per variety). */
const CROPS: ReadonlyArray<{ id: string; name: Lang2 }> = [
  { id: 'rice-irri', name: { en: 'Rice (IRRI)', ur: 'چاول (اری)' } },
  { id: 'rice-basmati-385', name: { en: 'Basmati 385 rice', ur: 'باسمتی 385 چاول' } },
  { id: 'rice-super-basmati-new', name: { en: 'Super Basmati rice (new)', ur: 'سپر باسمتی چاول (نیا)' } },
  { id: 'rice-super-basmati-old', name: { en: 'Super Basmati rice (old)', ur: 'سپر باسمتی چاول (پرانا)' } },
  { id: 'rice-kainat-new', name: { en: 'Kainat rice (new)', ur: 'کائنات چاول (نیا)' } },
  { id: 'rice-kainat-old', name: { en: 'Kainat rice (old)', ur: 'کائنات چاول (پرانا)' } },
  { id: 'paddy-kainat', name: { en: 'Kainat paddy (munji)', ur: 'کائنات دھان (مونجی)' } },
  { id: 'potato-store', name: { en: 'Potato (store)', ur: 'آلو (سٹور)' } },
];

/** One mandi entry per district (AMIS gives a district rate), plus Chichawatni, which AMIS names on its own. */
const MARKETS: ReadonlyArray<{ id: string; districtId: string; name: Lang2 }> = [
  { id: 'vehari-amis', districtId: 'vehari', name: { en: 'Vehari (AMIS rate)', ur: 'وہاڑی (AMIS ریٹ)' } },
  { id: 'multan-amis', districtId: 'multan', name: { en: 'Multan (AMIS rate)', ur: 'ملتان (AMIS ریٹ)' } },
  { id: 'lahore-amis', districtId: 'lahore', name: { en: 'Lahore (AMIS rate)', ur: 'لاہور (AMIS ریٹ)' } },
  { id: 'faisalabad-amis', districtId: 'faisalabad', name: { en: 'Faisalabad (AMIS rate)', ur: 'فیصل آباد (AMIS ریٹ)' } },
  { id: 'sahiwal-amis', districtId: 'sahiwal', name: { en: 'Sahiwal (AMIS rate)', ur: 'ساہیوال (AMIS ریٹ)' } },
  { id: 'sahiwal-chichawatni-amis', districtId: 'sahiwal', name: { en: 'Chichawatni (AMIS rate)', ur: 'چیچہ وطنی (AMIS ریٹ)' } },
  { id: 'muzaffargarh-amis', districtId: 'muzaffargarh', name: { en: 'Muzaffargarh (AMIS rate)', ur: 'مظفر گڑھ (AMIS ریٹ)' } },
];

const D = '2026-12-28';

/** [mandi id, crop id, rupees per 100 kg as published, market date] */
const ROWS: ReadonlyArray<readonly [string, string, number, string]> = [
  // Vehari
  ['vehari-amis', 'maize', 6008, '2026-12-24'],
  ['vehari-amis', 'rice-irri', 10750, D],
  ['vehari-amis', 'rice-kainat-new', 33750, D],
  ['vehari-amis', 'rice-kainat-old', 31750, D],
  ['vehari-amis', 'cotton', 21938, '2026-12-18'],
  ['vehari-amis', 'potato', 4150, D],
  ['vehari-amis', 'potato-store', 2350, D],
  ['vehari-amis', 'onion', 6200, D],
  ['vehari-amis', 'tomato', 7050, D],
  // Multan
  ['multan-amis', 'maize', 6625, D],
  ['multan-amis', 'rice-irri', 10875, D],
  ['multan-amis', 'rice-basmati-385', 16125, D],
  ['multan-amis', 'rice-kainat-new', 29375, D],
  ['multan-amis', 'rice-kainat-old', 29750, D],
  ['multan-amis', 'potato', 3488, D],
  ['multan-amis', 'potato-store', 3575, '2026-12-23'],
  ['multan-amis', 'onion', 6375, D],
  ['multan-amis', 'tomato', 6717, D],
  // Lahore
  ['lahore-amis', 'rice-super-basmati-new', 27000, D],
  ['lahore-amis', 'rice-super-basmati-old', 37000, D],
  ['lahore-amis', 'potato', 3800, D],
  ['lahore-amis', 'onion', 6250, D],
  ['lahore-amis', 'tomato', 7850, D],
  // Faisalabad
  ['faisalabad-amis', 'wheat', 14000, D],
  ['faisalabad-amis', 'maize', 7625, D],
  ['faisalabad-amis', 'rice-irri', 9750, D],
  ['faisalabad-amis', 'rice-basmati-385', 13500, D],
  ['faisalabad-amis', 'rice-super-basmati-new', 25000, D],
  ['faisalabad-amis', 'rice-super-basmati-old', 26000, D],
  ['faisalabad-amis', 'rice-kainat-new', 23750, D],
  ['faisalabad-amis', 'rice-kainat-old', 29000, D],
  ['faisalabad-amis', 'potato', 3696, D],
  ['faisalabad-amis', 'potato-store', 2779, '2026-12-21'],
  ['faisalabad-amis', 'onion', 6179, D],
  ['faisalabad-amis', 'tomato', 7854, D],
  // Sahiwal district: Chichawatni
  ['sahiwal-chichawatni-amis', 'wheat', 15488, D],
  ['sahiwal-chichawatni-amis', 'cotton', 21750, D],
  ['sahiwal-chichawatni-amis', 'paddy-kainat', 12250, D],
  // Sahiwal
  ['sahiwal-amis', 'maize', 6213, D],
  ['sahiwal-amis', 'rice-super-basmati-new', 25600, D],
  ['sahiwal-amis', 'rice-super-basmati-old', 30650, D],
  ['sahiwal-amis', 'rice-kainat-new', 25600, '2026-12-10'],
  ['sahiwal-amis', 'rice-kainat-old', 30600, '2026-12-02'],
  ['sahiwal-amis', 'potato', 3350, D],
  ['sahiwal-amis', 'potato-store', 3450, '2026-12-05'],
  ['sahiwal-amis', 'onion', 6150, D],
  ['sahiwal-amis', 'tomato', 7125, D],
  // Muzaffargarh
  ['muzaffargarh-amis', 'potato', 4625, D],
  ['muzaffargarh-amis', 'potato-store', 2000, D],
  ['muzaffargarh-amis', 'onion', 6175, D],
  ['muzaffargarh-amis', 'tomato', 5725, D],
];

const districtOf = new Map(MARKETS.map((m) => [m.id, m.districtId]));

export const BUNDLED_CROPS = CROPS;
export const BUNDLED_MARKETS = MARKETS;
export const BUNDLED_PRICES: readonly MandiPriceDto[] = ROWS.map(([marketId, commodityId, per100kg, marketDate]) => {
  const price = per100kgToPerMaund(per100kg);
  return {
    commodityId,
    marketId,
    districtId: districtOf.get(marketId) ?? '',
    marketDate,
    min: price,
    modal: price,
    max: price,
    unit: MANDI_UNIT,
    currency: 'PKR',
    source: AMIS_SOURCE,
    sample: false,
  };
});

/**
 * Adds the bundled AMIS prices, with the crops and mandis they need, to a store that does not have them yet.
 * Cheap once done (one count). Never changes or re-adds anything an admin hid or edited. Returns how many prices were added.
 */
export async function ensureBundledPrices(repo: MandiCatalogRepo & MandiImportRepo): Promise<number> {
  if ((await repo.countBySource(AMIS_SOURCE)) >= BUNDLED_PRICES.length) return 0;
  // createX returns null when the id already exists, so an admin's changes to these crops and mandis stay.
  for (const c of BUNDLED_CROPS) await repo.createCommodity({ id: c.id, name: c.name, unit: MANDI_UNIT, active: true });
  for (const m of BUNDLED_MARKETS) await repo.createMarket({ id: m.id, name: m.name, districtId: m.districtId, active: true });
  return repo.insertMissingPrices([...BUNDLED_PRICES]);
}
