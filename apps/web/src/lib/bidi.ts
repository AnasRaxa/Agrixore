/**
 * Wraps left-to-right text (versions, codes, numbers with dots) in Unicode isolate marks so it keeps
 * its order inside right-to-left Urdu sentences ("0.4.0-experimental" instead of "experimental-0.4.0").
 */
export function ltr(text: string): string {
  return `⁦${text}⁩`;
}
