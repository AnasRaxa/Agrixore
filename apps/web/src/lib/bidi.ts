/**
 * Wraps left-to-right text (versions, codes, numbers with dots) in Unicode isolate marks so it keeps
 * its order inside right-to-left Urdu sentences ("0.4.0-experimental" instead of "experimental-0.4.0").
 */
export function ltr(text: string): string {
  return `⁦${text}⁩`;
}

/**
 * Wraps text typed by people (ad titles, names, places), which may be Urdu or English, so it takes its direction from
 * its own first letter and does not reorder the sentence around it.
 */
export function isolate(text: string): string {
  return `⁨${text}⁩`;
}
