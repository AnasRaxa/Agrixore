export interface PriceRow {
  commodityId: string;
  districtId: string;
  /** Market the price is from. Missing in prices cached by older app versions and in built-in sample rows. */
  marketId?: string;
  min: number;
  modal: number;
  max: number;
  /** For example "PKR/40kg". Missing in prices cached by older app versions: those were all per 40 kg. */
  unit?: string;
  /** ISO date of the market day. null for sample data. */
  marketDate: string | null;
  sample: boolean;
}
