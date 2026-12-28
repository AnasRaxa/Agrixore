import { UNITS } from './constants';

export type AreaUnit = 'acre' | 'kanal' | 'marla';

const SQFT: Record<AreaUnit, number> = {
  acre: UNITS.sqFtPerAcre,
  kanal: UNITS.sqFtPerMarla * UNITS.marlaPerKanal,
  marla: UNITS.sqFtPerMarla,
};

export function convertArea(value: number, from: AreaUnit, to: AreaUnit): number {
  return (value * SQFT[from]) / SQFT[to];
}

export function kgToMaund(kg: number): number {
  return kg / UNITS.kgPerMaund;
}

/** A price per 100 kg as a price per maund (40 kg), rounded to whole rupees. */
export function per100kgToPerMaund(pricePer100kg: number): number {
  return Math.round((pricePer100kg * UNITS.kgPerMaund) / 100);
}
