import type { Lang } from '@agrixore/shared';

/** Western digits are used in both languages by default (PRODUCT.md F-I18N-01). */
const LOCALES: Record<Lang, string> = { en: 'en-GB', ur: 'ur-PK-u-nu-latn' };

export function formatNumber(value: number, lang: Lang, maximumFractionDigits = 0): string {
  return new Intl.NumberFormat(LOCALES[lang], { maximumFractionDigits }).format(value);
}

export type ByteUnit = 'kb' | 'mb' | 'gb';

const KIB = 1024;

/** Splits a byte count into a localized amount and a unit key (`settings.storage.unit.<unit>`). */
export function formatBytes(bytes: number, lang: Lang): { amount: string; unit: ByteUnit } {
  if (bytes >= KIB ** 3) return { amount: formatNumber(bytes / KIB ** 3, lang, 1), unit: 'gb' };
  if (bytes >= KIB ** 2) return { amount: formatNumber(bytes / KIB ** 2, lang, 1), unit: 'mb' };
  return { amount: formatNumber(Math.max(0, bytes) / KIB, lang, 0), unit: 'kb' };
}

export function formatTime(timestamp: number, lang: Lang): string {
  return new Intl.DateTimeFormat(LOCALES[lang], { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' }).format(timestamp);
}

export function formatDay(isoDate: string, lang: Lang, style: 'long' | 'short' = 'long'): string {
  return new Intl.DateTimeFormat(LOCALES[lang], { weekday: style }).format(new Date(`${isoDate}T12:00:00`));
}

export function formatDate(isoDate: string, lang: Lang): string {
  return new Intl.DateTimeFormat(LOCALES[lang], { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${isoDate}T12:00:00`));
}

/** Today's date (YYYY-MM-DD) in Pakistan, the same time zone the forecast is requested in. */
export function todayInKarachi(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(now);
}

export function isStale(fetchedAt: number, hours: number): boolean {
  return Date.now() - fetchedAt > hours * 3_600_000;
}
