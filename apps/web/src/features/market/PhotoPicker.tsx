import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ImagePlus, X } from 'lucide-react';
import { AD_LIMITS } from '@agrixore/shared';
import { Notice } from '../../components/Notice';
import { photoUrl } from './api';
import { preparePhoto, type PreparedPhoto } from './photos';

export type PickedPhoto = { kind: 'saved'; id: string } | { kind: 'new'; photo: PreparedPhoto };

/** Up to three photos from the camera or gallery. They are shrunk and cleaned on the phone before upload. */
export function PhotoPicker({ value, onChange, error, hint }: { value: PickedPhoto[]; onChange: (p: PickedPhoto[]) => void; error?: string; /** Replaces the marketplace hint. */ hint?: string }) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const full = value.length >= AD_LIMITS.maxPhotos;

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setFailed(false);
    const next = [...value];
    for (const file of Array.from(files).slice(0, AD_LIMITS.maxPhotos - value.length)) {
      try {
        next.push({ kind: 'new', photo: await preparePhoto(file) });
      } catch {
        setFailed(true);
      }
    }
    onChange(next);
    setBusy(false);
    if (input.current) input.current.value = '';
  };
  const remove = (i: number) => {
    const p = value[i];
    if (p?.kind === 'new') URL.revokeObjectURL(p.photo.url);
    onChange(value.filter((_, j) => j !== i));
  };

  return (
    <fieldset aria-describedby={error ? 'photos-error' : 'photos-hint'}>
      <legend className="mb-1 font-semibold">{t('market.form.photos')}</legend>
      <p id="photos-hint" className="mb-2 text-sm text-muted">{hint ?? t('market.form.photosHint', { max: AD_LIMITS.maxPhotos })}</p>
      <div className="flex flex-wrap gap-3">
        {value.map((p, i) => (
          <div key={p.kind === 'saved' ? p.id : p.photo.url} className="relative">
            <img src={p.kind === 'saved' ? photoUrl(p.id) : p.photo.url} alt={t('market.photoN', { n: i + 1 })} className="size-24 rounded-xl border border-line object-cover" />
            <button type="button" onClick={() => remove(i)} aria-label={t('market.form.removePhoto', { n: i + 1 })} className="absolute -end-2 -top-2 grid size-9 place-items-center rounded-full bg-clay text-white shadow">
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>
        ))}
        {!full && (
          <button type="button" onClick={() => input.current?.click()} disabled={busy} className="grid size-24 place-items-center rounded-xl border-2 border-dashed border-leaf/50 text-center text-sm font-semibold text-leaf disabled:opacity-60">
            <span className="flex flex-col items-center gap-1"><ImagePlus aria-hidden="true" className="size-7" />{busy ? t('market.form.preparing') : t('market.form.addPhoto')}</span>
          </button>
        )}
      </div>
      <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(e) => void add(e.target.files)} tabIndex={-1} aria-hidden="true" />
      {failed && <Notice tone="warn" className="mt-2">{t('market.errors.photo')}</Notice>}
      {error && <p id="photos-error" role="alert" className="mt-1 text-sm font-semibold text-clay">{error}</p>}
    </fieldset>
  );
}
