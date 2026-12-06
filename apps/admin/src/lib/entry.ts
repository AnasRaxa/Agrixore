import { validatePriceValues, type AdminPriceDto, type PriceInput } from '@agrixore/shared';

/** What the person has typed for one crop. Kept as text so a half-typed number is not lost. */
export interface RowDraft { min: string; modal: string; max: string }
/** One row per crop id. A crop missing from the map counts as an empty row. */
export type Draft = Record<string, RowDraft>;

export const emptyRow = (): RowDraft => ({ min: '', modal: '', max: '' });
export const emptyDraft = (ids: readonly string[]): Draft => Object.fromEntries(ids.map((id) => [id, emptyRow()]));
/** The row for a crop, or an empty one. */
export const rowOf = (draft: Draft, id: string): RowDraft => draft[id] ?? emptyRow();

const rowFrom = (r: AdminPriceDto): RowDraft => ({ min: String(r.min), modal: String(r.modal), max: String(r.max) });
export const isBlank = (r: RowDraft): boolean => !r.min.trim() && !r.modal.trim() && !r.max.trim();
// "4,000" and "4000" are the same price.
const clean = (s: string): string => s.trim().replace(/,/g, '');
export const rowsEqual = (a: RowDraft, b: RowDraft): boolean => clean(a.min) === clean(b.min) && clean(a.modal) === clean(b.modal) && clean(a.max) === clean(b.max);

/** The form for prices already saved for one mandi and day. Crops not in `ids` are ignored. */
export function draftFromRecords(ids: readonly string[], records: AdminPriceDto[]): Draft {
  const draft = emptyDraft(ids);
  for (const r of records) if (r.commodityId in draft) draft[r.commodityId] = rowFrom(r);
  return draft;
}

/** The newest earlier price for each crop, to start from when the day has none yet. Never includes the given date or later. */
export function draftFromPrevious(ids: readonly string[], records: AdminPriceDto[], date: string): Draft {
  const draft = emptyDraft(ids);
  const seen = new Set<string>();
  for (const r of [...records].sort((a, b) => b.marketDate.localeCompare(a.marketDate))) {
    if (r.marketDate >= date || seen.has(r.commodityId) || !(r.commodityId in draft)) continue;
    seen.add(r.commodityId);
    draft[r.commodityId] = rowFrom(r);
  }
  return draft;
}

/** Fills only the empty rows of `draft` from `fallback`. Rows the person already typed are never replaced. */
export function fillBlanks(draft: Draft, fallback: Draft): Draft {
  const out = { ...draft };
  for (const id of Object.keys(draft)) if (isBlank(rowOf(draft, id))) out[id] = rowOf(fallback, id);
  return out;
}

const toNumber = (s: string): number => Number(clean(s));

/** Turns the form into prices to save. Empty rows are skipped; half-filled or invalid rows become errors. */
export function toBatch(ids: readonly string[], draft: Draft, marketId: string, marketDate: string): { prices: PriceInput[]; errors: Record<string, string> } {
  const prices: PriceInput[] = [];
  const errors: Record<string, string> = {};
  for (const commodityId of ids) {
    const row = rowOf(draft, commodityId);
    if (isBlank(row)) continue;
    if (!row.min.trim() || !row.modal.trim() || !row.max.trim()) {
      errors[commodityId] = 'Fill in all three prices, or leave the whole row empty.';
      continue;
    }
    const min = toNumber(row.min);
    const modal = toNumber(row.modal);
    const max = toNumber(row.max);
    const problem = validatePriceValues({ min, modal, max });
    if (problem) errors[commodityId] = problem;
    else prices.push({ commodityId, marketId, marketDate, min, modal, max });
  }
  return { prices, errors };
}
