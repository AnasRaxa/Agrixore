import type { DailyForecast } from './types';

/** General guide only: thresholds are placeholders pending agronomist review. */
export function sprayAdvice(windKmh: number, today: DailyForecast, rainingNow: boolean): 'rain' | 'wind' | 'ok' {
  if (rainingNow || today.rainMm >= 1 || today.rainProb >= 50) return 'rain';
  return windKmh > 15 ? 'wind' : 'ok';
}
