import type { Lang2 } from '@agrixore/shared';
import { ApiError } from '../api';
import { inputClass } from './ui';

/** Field messages from a failed save ("name.en" -> "Enter the English name"). */
export function fieldErrors(error: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (error instanceof ApiError) for (const d of error.details ?? []) out[d.path] ??= d.message;
  return out;
}

/** The error to show above a form: the server's message when no field message explains it. */
export function formError(error: unknown, fields: Record<string, string>): string | null {
  if (!error || Object.keys(fields).length > 0) return null;
  return error instanceof ApiError ? error.message : 'Could not save. Please try again.';
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <p id={id} className="mt-1 text-sm text-clay">{message}</p> : null;
}

/** English and Urdu name inputs. Both are required: farmers can read the app in either language. */
export function NameFields({ idPrefix, value, onChange, errors, what }: { idPrefix: string; value: Lang2; onChange: (v: Lang2) => void; errors: Record<string, string>; what: string }) {
  return (
    <>
      <div>
        <label htmlFor={`${idPrefix}-en`} className="mb-1 block text-sm font-medium">{what} name (English)</label>
        <input
          id={`${idPrefix}-en`}
          value={value.en}
          onChange={(e) => onChange({ ...value, en: e.target.value })}
          aria-invalid={errors['name.en'] ? true : undefined}
          aria-describedby={errors['name.en'] ? `${idPrefix}-en-err` : undefined}
          className={`${inputClass} ${errors['name.en'] ? 'border-clay' : ''}`}
          autoComplete="off"
        />
        <FieldError id={`${idPrefix}-en-err`} message={errors['name.en']} />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-ur`} className="mb-1 block text-sm font-medium">{what} name (Urdu)</label>
        <input
          id={`${idPrefix}-ur`}
          lang="ur"
          dir="rtl"
          value={value.ur}
          onChange={(e) => onChange({ ...value, ur: e.target.value })}
          aria-invalid={errors['name.ur'] ? true : undefined}
          aria-describedby={errors['name.ur'] ? `${idPrefix}-ur-err` : undefined}
          className={`${inputClass} font-urdu ${errors['name.ur'] ? 'border-clay' : ''}`}
          autoComplete="off"
        />
        <FieldError id={`${idPrefix}-ur-err`} message={errors['name.ur']} />
      </div>
    </>
  );
}

export { FieldError };

/** "Shown" / "Hidden" badge. */
export function StatusBadge({ active }: { active: boolean }) {
  return active
    ? <span className="rounded-full bg-tint px-2.5 py-1 text-xs font-semibold text-canopy">Shown</span>
    : <span className="rounded-full bg-grain-tint px-2.5 py-1 text-xs font-semibold text-grain">Hidden</span>;
}
