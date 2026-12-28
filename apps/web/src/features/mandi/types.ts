export interface PriceRow {
  commodityId: string;
  districtId: string;
  /** Market the price is from. Missing in prices cached by older app versions. */
  marketId?: string;
  min: number;
  modal: number;
  max: number;
  /** For example "PKR/40kg". Missing in prices cached by older app versions: those were all per 40 kg. */
  unit?: string;
  /** ISO date of the market day. */
  marketDate: string | null;
  /** Where the price comes from ("manual" = typed in by the admin). Missing in prices cached by older app versions. */
  source?: string;
  /** true = made-up preview data from an old app or server version. Never shown. */
  sample: boolean;
}
