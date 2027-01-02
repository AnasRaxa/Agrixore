import { db, type PriceTarget } from '../../db/db';
import { newId } from '../../lib/id';
import type { PriceRow } from './types';

export interface TargetHit { target: PriceTarget; row: PriceRow }

/** Pure: which active targets are met by real (non-sample) prices. Checked when the app opens (PRODUCT.md F-MD-04). */
export function evaluateTargets(rows: PriceRow[], targets: PriceTarget[]): TargetHit[] {
  const hits: TargetHit[] = [];
  for (const target of targets) {
    if (!target.active) continue;
    // A district can have several mandis: report the best price for the farmer's direction.
    const sign = target.direction === 'above' ? 1 : -1;
    const row = rows
      .filter((r) => !r.sample && r.commodityId === target.commodityId && r.districtId === target.district)
      .sort((a, b) => sign * (b.modal - a.modal))[0];
    if (row && sign * (row.modal - target.target) >= 0) hits.push({ target, row });
  }
  return hits;
}

export const targetRepo = {
  add: (t: Omit<PriceTarget, 'id' | 'active'>) => db.priceTargets.add({ ...t, id: newId(), active: true }),
  remove: (id: string) => db.priceTargets.delete(id),
  list: () => db.priceTargets.toArray(),
};
