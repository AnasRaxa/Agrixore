import { z } from 'zod';
import { AD_CATEGORIES, AD_KINDS, AD_LIMITS, ALL_AD_PRICE_UNITS, DISTRICT_IDS, REPORT_REASONS, isUnitForKind, normalizePakPhone } from '@agrixore/shared';

/** Messages are for developers and the admin dashboard; the farmer app shows its own translated text for each field. */
const phone = z
  .string()
  .max(30)
  .transform((s, ctx) => {
    const p = normalizePakPhone(s);
    if (!p) {
      ctx.addIssue({ code: 'custom', message: 'Enter a mobile number like 0300 1234567' });
      return z.NEVER;
    }
    return p;
  });
const password = z.string().min(AD_LIMITS.passwordMin, `Use at least ${AD_LIMITS.passwordMin} characters`).max(AD_LIMITS.passwordMax, 'That password is too long');
const district = z.enum(DISTRICT_IDS, 'Choose a district from the list');
const name = z.string().trim().min(2, 'Enter your name').max(AD_LIMITS.name, 'That name is too long');

export const signUpSchema = z.object({ phone, password, name, districtId: district });
export const signInSchema = z.object({ phone, password: z.string().min(1, 'Enter your password').max(200) });
export const profileSchema = z.object({ name, districtId: district });
export const deleteAccountSchema = z.object({ password: z.string().min(1, 'Enter your password').max(200) });

export const adInputSchema = z
  .object({
    category: z.enum(AD_CATEGORIES),
    kind: z.enum(AD_KINDS),
    title: z.string().trim().min(3, 'Write a short title').max(AD_LIMITS.title, 'The title is too long'),
    description: z.string().trim().max(AD_LIMITS.description, 'The description is too long').default(''),
    price: z.number('Enter the price').int('Use whole rupees').min(1, 'Enter the price').max(AD_LIMITS.maxPrice, 'The price is too high'),
    priceUnit: z.enum(ALL_AD_PRICE_UNITS),
    negotiable: z.boolean().default(false),
    districtId: district,
    place: z.string().trim().max(AD_LIMITS.place, 'The place name is too long').optional().transform((s) => s || undefined),
    whatsapp: z.boolean().default(false),
  })
  .superRefine((a, ctx) => {
    if (!isUnitForKind(a.kind, a.priceUnit)) ctx.addIssue({ code: 'custom', path: ['priceUnit'], message: 'This price unit does not fit this kind of ad' });
  });

/** A photo sent as base64 JPEG bytes (no data: prefix). The size is checked again after decoding. */
export const photoDataSchema = z
  .string()
  .max(Math.ceil(AD_LIMITS.photoBytes / 3) * 4 + 4, 'The photo is too large')
  .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'The photo could not be read')
  .transform((s) => Buffer.from(s, 'base64'));
export const photoId = z.string().regex(/^[a-f0-9]{32}$/, 'Unknown photo');

export const createAdSchema = z.object({
  ad: adInputSchema,
  photos: z.array(photoDataSchema).min(1, 'Add at least one photo').max(AD_LIMITS.maxPhotos, `Add at most ${AD_LIMITS.maxPhotos} photos`),
});
export const updateAdSchema = z
  .object({
    ad: adInputSchema,
    keepPhotoIds: z.array(photoId).max(AD_LIMITS.maxPhotos).default([]),
    newPhotos: z.array(photoDataSchema).max(AD_LIMITS.maxPhotos).default([]),
  })
  .superRefine((b, ctx) => {
    const total = b.keepPhotoIds.length + b.newPhotos.length;
    if (total < 1) ctx.addIssue({ code: 'custom', path: ['photos'], message: 'Add at least one photo' });
    if (total > AD_LIMITS.maxPhotos) ctx.addIssue({ code: 'custom', path: ['photos'], message: `Add at most ${AD_LIMITS.maxPhotos} photos` });
  });

export const reportSchema = z.object({
  reason: z.enum(REPORT_REASONS),
  note: z.string().trim().max(AD_LIMITS.reportNote).optional().transform((s) => s || undefined),
});

export const adIdParams = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/i, 'Unknown ad') });
export const photoParams = z.object({ id: photoId });

export const ADMIN_AD_VIEWS = ['pending', 'reported', 'live', 'rejected', 'closed', 'all'] as const;
export const adminAdsQuery = z.object({ view: z.enum(ADMIN_AD_VIEWS).default('pending') });
export const rejectSchema = z.object({ reason: z.string().trim().min(3, 'Tell the seller why').max(AD_LIMITS.rejectReason, 'Keep the reason short') });
export const blockSchema = z.object({ blocked: z.boolean() });
export const farmerIdParams = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/i, 'Unknown farmer') });
