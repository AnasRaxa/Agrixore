import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation } from '@tanstack/react-query';
import { ChevronLeft, ShieldCheck, WifiOff } from 'lucide-react';
import { AD_CATEGORIES, AD_LIMITS, AD_PRICE_UNITS, type AdCategory, type AdInput, type AdKind, type AdPriceUnit, type FarmerAccountDto, type MyAdDto } from '@agrixore/shared';
import { Button } from '../../components/Button';
import { Chip } from '../../components/Chip';
import { Notice } from '../../components/Notice';
import { useOnline } from '../../lib/online';
import { errorKey, sellerCall } from './api';
import { parsePrice } from './ads';
import { DistrictSelect, inputClass } from './parts';
import { PhotoPicker, type PickedPhoto } from './PhotoPicker';
import { useAccount } from './useAccount';
import { useMyAds, useRefreshMarket } from './useAds';

interface Form {
  category: AdCategory | null;
  kind: AdKind;
  title: string;
  description: string;
  price: string;
  priceUnit: AdPriceUnit;
  negotiable: boolean;
  districtId: string;
  place: string;
  whatsapp: boolean;
}

const blank = (districtId: string): Form => ({ category: null, kind: 'sale', title: '', description: '', price: '', priceUnit: 'each', negotiable: false, districtId, place: '', whatsapp: true });
const formOf = (a: MyAdDto): Form => ({
  category: a.category, kind: a.kind, title: a.title, description: a.description, price: String(a.price), priceUnit: a.priceUnit, negotiable: a.negotiable,
  districtId: a.districtId, place: a.place ?? '', whatsapp: a.whatsapp,
});

type Errors = Partial<Record<'category' | 'title' | 'price' | 'districtId' | 'photos', string>>;

function validate(f: Form, photos: PickedPhoto[]): Errors {
  const e: Errors = {};
  if (!f.category) e.category = 'market.form.errors.category';
  if (f.title.trim().length < 3) e.title = 'market.form.errors.title';
  const price = parsePrice(f.price);
  if (price === null || price < 1 || price > AD_LIMITS.maxPrice) e.price = 'market.form.errors.price';
  if (!f.districtId) e.districtId = 'market.form.errors.district';
  if (photos.length === 0) e.photos = 'market.form.errors.photos';
  return e;
}

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-semibold">{label}</label>
      {hint && <p className="mb-1 text-sm text-muted">{hint}</p>}
      {children}
      {error && <p id={`${id}-error`} role="alert" className="mt-1 text-sm font-semibold text-clay">{error}</p>}
    </div>
  );
}

function AdForm({ account, editing }: { account: FarmerAccountDto; editing: MyAdDto | null }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const online = useOnline();
  const refresh = useRefreshMarket();
  const [form, setForm] = useState<Form>(() => (editing ? formOf(editing) : blank(account.districtId)));
  const [photos, setPhotos] = useState<PickedPhoto[]>(() => editing?.photoIds.map((id) => ({ kind: 'saved' as const, id })) ?? []);
  const [errors, setErrors] = useState<Errors>({});
  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    // A fixed field loses its message straight away.
    setErrors((e) => (k in e ? { ...e, [k]: undefined } : e));
  };

  const save = useMutation({
    mutationFn: async () => {
      const ad: AdInput = {
        category: form.category ?? 'seeds', kind: form.kind, title: form.title.trim(), description: form.description.trim(), price: parsePrice(form.price) ?? 0,
        priceUnit: form.priceUnit, negotiable: form.negotiable, districtId: form.districtId, ...(form.place.trim() ? { place: form.place.trim() } : {}), whatsapp: form.whatsapp,
      };
      const fresh = photos.flatMap((p) => (p.kind === 'new' ? [p.photo.base64] : []));
      if (editing) {
        const keepPhotoIds = photos.flatMap((p) => (p.kind === 'saved' ? [p.id] : []));
        return sellerCall<MyAdDto>('PUT', `/my/ads/${encodeURIComponent(editing.id)}`, { ad, keepPhotoIds, newPhotos: fresh });
      }
      return sellerCall<MyAdDto>('POST', '/my/ads', { ad, photos: fresh });
    },
    onSuccess: async () => {
      await refresh();
      navigate('/market/mine', { state: { sent: true } });
    },
  });

  const submit = () => {
    const found = validate(form, photos);
    setErrors(found);
    if (Object.keys(found).length === 0) save.mutate();
  };
  const err = (k: keyof Errors) => (errors[k] ? t(errors[k]) : undefined);
  const units = AD_PRICE_UNITS[form.kind];

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Notice icon={<ShieldCheck aria-hidden="true" className="size-5" />}>{editing ? t('market.form.recheck') : t('market.form.rules')}</Notice>

      <fieldset aria-describedby={errors.category ? 'category-error' : undefined}>
        <legend className="mb-2 font-semibold">{t('market.form.category')}</legend>
        <div className="flex flex-wrap gap-2">
          {AD_CATEGORIES.map((c) => <Chip key={c} selected={form.category === c} onClick={() => set('category', c)}>{t(`market.category.${c}`)}</Chip>)}
        </div>
        <p className="mt-1 text-sm text-muted">{t('market.form.notAllowed')}</p>
        {errors.category && <p id="category-error" role="alert" className="mt-1 text-sm font-semibold text-clay">{err('category')}</p>}
      </fieldset>

      <fieldset>
        <legend className="mb-2 font-semibold">{t('market.form.kind')}</legend>
        <div className="flex gap-2">
          {(['sale', 'rent'] as const).map((k) => (
            <Chip key={k} selected={form.kind === k} onClick={() => setForm((f) => ({ ...f, kind: k, priceUnit: AD_PRICE_UNITS[k][0] }))}>{t(`market.kind.${k}`)}</Chip>
          ))}
        </div>
      </fieldset>

      <Field id="ad-title" label={t('market.form.title')} hint={t('market.form.titleHint')} error={err('title')}>
        <input id="ad-title" value={form.title} onChange={(e) => set('title', e.target.value)} maxLength={AD_LIMITS.title} aria-invalid={!!errors.title} aria-describedby={errors.title ? 'ad-title-error' : undefined} className={inputClass} />
      </Field>

      <Field id="ad-description" label={t('market.form.description')} hint={t('market.form.descriptionHint')}>
        <textarea id="ad-description" value={form.description} onChange={(e) => set('description', e.target.value)} maxLength={AD_LIMITS.description} rows={4} className={inputClass} />
      </Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="ad-price" label={t('market.form.price')} error={err('price')}>
          <input id="ad-price" inputMode="numeric" autoComplete="off" value={form.price} onChange={(e) => set('price', e.target.value)} aria-invalid={!!errors.price} aria-describedby={errors.price ? 'ad-price-error' : undefined} className={`${inputClass} tabular-nums`} dir="ltr" />
        </Field>
        <Field id="ad-unit" label={t('market.form.unit')}>
          <select id="ad-unit" value={form.priceUnit} onChange={(e) => set('priceUnit', e.target.value as AdPriceUnit)} className={inputClass}>
            {units.map((u) => <option key={u} value={u}>{t(`market.unit.${u}`)}</option>)}
          </select>
        </Field>
      </div>
      <label className="flex min-h-12 items-center gap-3">
        <input type="checkbox" checked={form.negotiable} onChange={(e) => set('negotiable', e.target.checked)} className="size-5 accent-leaf" />{t('market.form.negotiable')}
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <DistrictSelect id="ad-district" value={form.districtId} onChange={(v) => set('districtId', v)} label={t('market.form.district')} />
          {errors.districtId && <p role="alert" className="mt-1 text-sm font-semibold text-clay">{err('districtId')}</p>}
        </div>
        <Field id="ad-place" label={t('market.form.place')}>
          <input id="ad-place" value={form.place} onChange={(e) => set('place', e.target.value)} maxLength={AD_LIMITS.place} className={inputClass} />
        </Field>
      </div>

      <PhotoPicker value={photos} onChange={(p) => { setPhotos(p); setErrors((e) => ({ ...e, photos: undefined })); }} error={err('photos')} />

      <label className="flex min-h-12 items-center gap-3">
        <input type="checkbox" checked={form.whatsapp} onChange={(e) => set('whatsapp', e.target.checked)} className="size-5 accent-leaf" />{t('market.form.whatsapp')}
      </label>
      <p className="text-sm text-muted">{t('market.form.phoneNote')}</p>

      {!online && <Notice icon={<WifiOff aria-hidden="true" className="size-5" />}>{t('market.form.offline')}</Notice>}
      {Object.values(errors).some(Boolean) && <Notice tone="warn">{t('market.form.fix')}</Notice>}
      {save.isError && <Notice tone="warn">{t(errorKey(save.error))}</Notice>}
      <Button type="submit" className="w-full sm:w-auto" disabled={!online || save.isPending}>{save.isPending ? t('market.form.sending') : editing ? t('market.form.saveEdit') : t('market.form.send')}</Button>
    </form>
  );
}

export function AdFormPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const location = useLocation();
  const { ready, account } = useAccount();
  const mine = useMyAds();
  if (!ready) return <p role="status" className="py-10 text-center text-muted">{t('common.loading')}</p>;
  if (!account) return <Navigate to={`/market/account?next=${encodeURIComponent(location.pathname)}`} replace />;
  const editing = id ? (mine.ads.find((a) => a.id === id) ?? null) : null;

  return (
    <section className="mx-auto max-w-2xl space-y-4 pt-2">
      <Link to={id ? '/market/mine' : '/market'} className="inline-flex min-h-12 items-center gap-1 font-semibold text-leaf"><ChevronLeft aria-hidden="true" className="size-5 rtl:rotate-180" />{t('market.back')}</Link>
      <h1 className="text-2xl font-bold text-canopy">{id ? t('market.form.editTitle') : t('market.form.newTitle')}</h1>
      {id && mine.loading && <p role="status" className="py-6 text-center text-muted">{t('common.loading')}</p>}
      {id && !mine.loading && !editing && <Notice tone="warn">{t('market.errors.notFound')}</Notice>}
      {(!id || editing) && <AdForm key={editing?.id ?? 'new'} account={account} editing={editing} />}
    </section>
  );
}
