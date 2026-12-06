import { z } from 'zod';
import { DISTRICT_IDS, NOTICE_LIMITS, NOTICE_LINKS, NOTICE_TYPES, PROVINCE_IDS, isRealDate } from '@agrixore/shared';

const text = (what: string, max: number) => z.string(`Enter the ${what}`).trim().min(1, `Enter the ${what}`).max(max, `Keep the ${what} under ${max} characters`);
const day = z.string().refine(isRealDate, 'Use a real date in the format YYYY-MM-DD');
/** Empty form fields mean "not given". */
const blankToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

export const noticeInputSchema = z
  .object({
    status: z.enum(['draft', 'published']),
    type: z.enum(NOTICE_TYPES, 'Choose a type'),
    title: z.object({ en: text('English title', NOTICE_LIMITS.title), ur: text('Urdu title', NOTICE_LIMITS.title) }),
    body: z.object({ en: text('English text', NOTICE_LIMITS.body), ur: text('Urdu text', NOTICE_LIMITS.body) }),
    districtIds: z.array(z.enum(DISTRICT_IDS, 'Unknown district')).max(DISTRICT_IDS.length).default([]),
    provinces: z.array(z.enum(PROVINCE_IDS, 'Unknown province')).max(PROVINCE_IDS.length).default([]),
    crops: z.array(z.string().regex(/^[a-z0-9-]{1,64}$/, 'Unknown crop')).max(50).default([]),
    urgent: z.boolean().default(false),
    sourceName: text('source', NOTICE_LIMITS.sourceName),
    sourceUrl: z.preprocess(
      blankToUndefined,
      z.url({ protocol: /^https?$/, message: 'Use a full web address starting with https://' }).max(500).optional(),
    ),
    startsOn: day,
    endsOn: day,
    link: z.preprocess(blankToUndefined, z.enum(NOTICE_LINKS).optional()),
  })
  .superRefine((n, ctx) => {
    if (n.endsOn < n.startsOn) ctx.addIssue({ code: 'custom', path: ['endsOn'], message: 'The last day must be on or after the first day' });
    const days = (Date.parse(n.endsOn) - Date.parse(n.startsOn)) / 86_400_000;
    if (days > NOTICE_LIMITS.maxDays) ctx.addIssue({ code: 'custom', path: ['endsOn'], message: 'A notice can be shown for at most one year' });
    // Scheme notices send farmers to apply somewhere, so they must point at the official page.
    if (n.type === 'scheme' && !n.sourceUrl) ctx.addIssue({ code: 'custom', path: ['sourceUrl'], message: 'Government scheme notices need a link to the official page' });
  });

export const noticeListQuery = z.object({ status: z.preprocess(blankToUndefined, z.enum(['draft', 'published']).optional()) });
export const noticeIdParams = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id') });
