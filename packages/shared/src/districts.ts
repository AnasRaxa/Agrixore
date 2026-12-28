/**
 * Starter list of places with approximate coordinates (good enough for weather at about 10 km resolution).
 * TODO(owner): replace with a verified list of Pakistani districts (open decision, ARCHITECTURE.md section 17).
 * Shared so the farmer app, the API and the admin dashboard all use the same ids.
 */
/** Provinces and territories of the listed districts. Used to send a notice to a whole province. */
export const PROVINCES = [
  { id: 'punjab', name: { en: 'Punjab', ur: 'پنجاب' } },
  { id: 'sindh', name: { en: 'Sindh', ur: 'سندھ' } },
  { id: 'kp', name: { en: 'Khyber Pakhtunkhwa', ur: 'خیبر پختونخوا' } },
  { id: 'balochistan', name: { en: 'Balochistan', ur: 'بلوچستان' } },
  { id: 'ict', name: { en: 'Islamabad Capital Territory', ur: 'اسلام آباد' } },
] as const;
export type ProvinceId = (typeof PROVINCES)[number]['id'];
export const PROVINCE_IDS = PROVINCES.map((p) => p.id) as [ProvinceId, ...ProvinceId[]];

export interface District {
  id: string;
  name: { en: string; ur: string };
  province: ProvinceId;
  lat: number;
  lon: number;
}

export const DISTRICTS: readonly District[] = [
  { id: 'lahore', name: { en: 'Lahore', ur: 'لاہور' }, province: 'punjab', lat: 31.55, lon: 74.34 },
  { id: 'faisalabad', name: { en: 'Faisalabad', ur: 'فیصل آباد' }, province: 'punjab', lat: 31.42, lon: 73.08 },
  { id: 'multan', name: { en: 'Multan', ur: 'ملتان' }, province: 'punjab', lat: 30.2, lon: 71.47 },
  { id: 'vehari', name: { en: 'Vehari', ur: 'وہاڑی' }, province: 'punjab', lat: 30.04, lon: 72.35 },
  { id: 'bahawalpur', name: { en: 'Bahawalpur', ur: 'بہاولپور' }, province: 'punjab', lat: 29.4, lon: 71.68 },
  { id: 'sahiwal', name: { en: 'Sahiwal', ur: 'ساہیوال' }, province: 'punjab', lat: 30.67, lon: 73.11 },
  { id: 'okara', name: { en: 'Okara', ur: 'اوکاڑہ' }, province: 'punjab', lat: 30.81, lon: 73.45 },
  { id: 'sargodha', name: { en: 'Sargodha', ur: 'سرگودھا' }, province: 'punjab', lat: 32.08, lon: 72.67 },
  { id: 'gujranwala', name: { en: 'Gujranwala', ur: 'گوجرانوالہ' }, province: 'punjab', lat: 32.16, lon: 74.19 },
  { id: 'rahim-yar-khan', name: { en: 'Rahim Yar Khan', ur: 'رحیم یار خان' }, province: 'punjab', lat: 28.42, lon: 70.3 },
  { id: 'jhang', name: { en: 'Jhang', ur: 'جھنگ' }, province: 'punjab', lat: 31.27, lon: 72.32 },
  { id: 'khanewal', name: { en: 'Khanewal', ur: 'خانیوال' }, province: 'punjab', lat: 30.3, lon: 71.93 },
  { id: 'muzaffargarh', name: { en: 'Muzaffargarh', ur: 'مظفر گڑھ' }, province: 'punjab', lat: 30.07, lon: 71.19 },
  { id: 'dera-ghazi-khan', name: { en: 'Dera Ghazi Khan', ur: 'ڈیرہ غازی خان' }, province: 'punjab', lat: 30.05, lon: 70.64 },
  { id: 'islamabad', name: { en: 'Islamabad', ur: 'اسلام آباد' }, province: 'ict', lat: 33.68, lon: 73.05 },
  { id: 'peshawar', name: { en: 'Peshawar', ur: 'پشاور' }, province: 'kp', lat: 34.01, lon: 71.58 },
  { id: 'karachi', name: { en: 'Karachi', ur: 'کراچی' }, province: 'sindh', lat: 24.86, lon: 67.01 },
  { id: 'quetta', name: { en: 'Quetta', ur: 'کوئٹہ' }, province: 'balochistan', lat: 30.18, lon: 66.99 },
];

export const DISTRICT_IDS = DISTRICTS.map((d) => d.id) as [string, ...string[]];
