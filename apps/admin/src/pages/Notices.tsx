import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Eye, EyeOff, Pencil, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { DISTRICTS, NOTICE_LIMITS, NOTICE_LINKS, NOTICE_TYPES, PROVINCES, addDays, todayInPakistan, type AdminNoticeDto, type NoticeInput, type NoticeLink, type NoticeType, type ProvinceId } from '@agrixore/shared';
import { api } from '../api';
import { useCommodities } from '../catalog';
import { FieldError, fieldErrors, formError } from '../components/CatalogForm';
import { Button, Card, Notice, Spinner, inputClass } from '../components/ui';
import { formatDate, formatDateTime } from '../lib/format';
import { DEFAULT_DAYS, NOTICE_TYPE_LABEL, areaSummary, blankNotice, inputOf, noticeState, type NoticeState } from '../lib/notices';

const KEY = ['notices'] as const;
const LINK_LABEL: Record<NoticeLink, string> = { mandi: 'Mandi prices', scan: 'Scan a leaf', weather: 'Weather' };
type Area = 'all' | 'provinces' | 'districts';

/** Sets or removes the in-app button ('' = no button). */
function withLink(n: NoticeInput, value: string): NoticeInput {
  const next = { ...n };
  delete next.link;
  return value ? { ...next, link: value as NoticeLink } : next;
}

const STATE_BADGE: Record<NoticeState, { label: string; cls: string }> = {
  live: { label: 'Live', cls: 'bg-tint text-canopy' },
  scheduled: { label: 'Starts later', cls: 'bg-tint text-canopy' },
  draft: { label: 'Draft', cls: 'bg-grain-tint text-grain' },
  ended: { label: 'Ended', cls: 'bg-paper text-muted border border-line' },
};

function TextField({ id, label, value, onChange, error, max, rtl, multiline }: { id: string; label: string; value: string; onChange: (v: string) => void; error?: string; max: number; rtl?: boolean; multiline?: boolean }) {
  const common = {
    id,
    value,
    onChange: (e: { target: { value: string } }) => onChange(e.target.value),
    'aria-invalid': error ? true : undefined,
    'aria-describedby': `${id}-count${error ? ` ${id}-err` : ''}`,
    className: `${inputClass} ${rtl ? 'font-urdu' : ''} ${error ? 'border-clay' : ''}`,
    ...(rtl ? { lang: 'ur', dir: 'rtl' as const } : {}),
  };
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">{label}</label>
      {multiline ? <textarea rows={4} {...common} /> : <input autoComplete="off" {...common} />}
      <p id={`${id}-count`} className={`mt-0.5 text-xs ${value.length > max ? 'text-clay' : 'text-muted'}`}>{value.length} / {max}</p>
      <FieldError id={`${id}-err`} message={error} />
    </div>
  );
}

/** How the notice will look in the farmer app, in one language. */
function Preview({ n, lang }: { n: NoticeInput; lang: 'en' | 'ur' }) {
  const ur = lang === 'ur';
  return (
    <div lang={lang} dir={ur ? 'rtl' : 'ltr'} className={`rounded-2xl border p-4 ${n.urgent ? 'border-clay/50 bg-clay-tint/40' : 'border-line bg-surface'} ${ur ? 'font-urdu' : ''}`}>
      <p className="text-xs font-semibold text-muted">{NOTICE_TYPE_LABEL[n.type]}{n.urgent ? ' · URGENT' : ''}</p>
      <p className="mt-1 font-bold text-canopy">{n.title[lang] || (ur ? 'عنوان' : 'Title')}</p>
      <p className="mt-1 whitespace-pre-line text-sm">{n.body[lang] || (ur ? 'متن' : 'Text')}</p>
      <p className="mt-2 text-xs text-muted">{areaSummary(n, lang)} · {n.sourceName || (ur ? 'ذریعہ' : 'Source')}</p>
    </div>
  );
}

function NoticeForm({ initial, editingId, onDone }: { initial: NoticeInput; editingId: string | null; onDone: (message: string) => void }) {
  const qc = useQueryClient();
  const crops = useCommodities();
  const [n, setN] = useState<NoticeInput>(initial);
  const [area, setArea] = useState<Area>(initial.districtIds.length ? 'districts' : initial.provinces.length ? 'provinces' : 'all');
  const save = useMutation({
    mutationFn: (input: NoticeInput) => (editingId ? api.updateNotice(editingId, input) : api.createNotice(input)),
    onSuccess: (saved) => {
      void qc.invalidateQueries({ queryKey: KEY });
      onDone(saved.status === 'published' ? `Published "${saved.title.en}". Farmers will see it the next time their app refreshes.` : `Saved "${saved.title.en}" as a draft. Farmers do not see drafts.`);
    },
  });
  const errors = fieldErrors(save.error);
  const problem = formError(save.error, errors);
  const set = <K extends keyof NoticeInput>(key: K, value: NoticeInput[K]) => setN((x) => ({ ...x, [key]: value }));
  const toggle = <T extends string>(list: T[], id: T): T[] => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const submit = (status: 'draft' | 'published') => {
    // Only the chosen kind of area is sent, so switching between them never leaves hidden choices behind.
    save.mutate({ ...n, status, districtIds: area === 'districts' ? n.districtIds : [], provinces: area === 'provinces' ? n.provinces : [] });
  };
  const changeType = (type: NoticeType) => setN((x) => ({ ...x, type, endsOn: editingId ? x.endsOn : addDays(x.startsOn, DEFAULT_DAYS[type]), urgent: editingId ? x.urgent : type === 'weather' || type === 'pest' ? x.urgent : false }));

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit('published'); }} className="space-y-5">
      <div className="flex gap-2 rounded-xl bg-grain-tint px-4 py-3 text-sm text-grain">
        <ShieldAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
        <p>Keep it short and simple. Always name the source. <strong>No brand names and no doses</strong>: for pests and diseases, tell farmers to use Scan or ask an agriculture officer.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="n-type" className="mb-1 block text-sm font-medium">Type</label>
          <select id="n-type" value={n.type} onChange={(e) => changeType(e.target.value as NoticeType)} className={inputClass}>
            {NOTICE_TYPES.map((t) => <option key={t} value={t}>{NOTICE_TYPE_LABEL[t]}</option>)}
          </select>
        </div>
        <label className="flex min-h-12 items-center gap-3 self-end rounded-xl border border-line px-3 py-2">
          <input type="checkbox" checked={n.urgent} onChange={(e) => set('urgent', e.target.checked)} className="size-5 accent-clay" />
          <span><span className="font-medium">Urgent</span> <span className="block text-xs text-muted">Shown first in its area. Use for warnings that need action now.</span></span>
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <TextField id="n-title-en" label="Title (English)" value={n.title.en} onChange={(v) => set('title', { ...n.title, en: v })} error={errors['title.en']} max={NOTICE_LIMITS.title} />
        <TextField id="n-title-ur" label="Title (Urdu)" value={n.title.ur} onChange={(v) => set('title', { ...n.title, ur: v })} error={errors['title.ur']} max={NOTICE_LIMITS.title} rtl />
        <TextField id="n-body-en" label="Text (English)" value={n.body.en} onChange={(v) => set('body', { ...n.body, en: v })} error={errors['body.en']} max={NOTICE_LIMITS.body} multiline />
        <TextField id="n-body-ur" label="Text (Urdu)" value={n.body.ur} onChange={(v) => set('body', { ...n.body, ur: v })} error={errors['body.ur']} max={NOTICE_LIMITS.body} rtl multiline />
      </div>

      <fieldset>
        <legend className="mb-1 text-sm font-medium">Who should see it first</legend>
        <p className="mb-2 text-xs text-muted">Every farmer can open every notice. Farmers in the chosen area see it at the top.</p>
        <div className="flex flex-wrap gap-2">
          {(['all', 'provinces', 'districts'] as const).map((a) => (
            <label key={a} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm ${area === a ? 'border-leaf bg-tint font-semibold text-canopy' : 'border-line'}`}>
              <input type="radio" name="n-area" value={a} checked={area === a} onChange={() => setArea(a)} className="accent-leaf" />
              {a === 'all' ? 'All Pakistan' : a === 'provinces' ? 'Provinces' : 'Districts'}
            </label>
          ))}
        </div>
        {area === 'provinces' && (
          <div className="mt-3 flex flex-wrap gap-2">
            {PROVINCES.map((p) => (
              <label key={p.id} className="flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-sm">
                <input type="checkbox" checked={n.provinces.includes(p.id)} onChange={() => set('provinces', toggle<ProvinceId>(n.provinces, p.id))} className="accent-leaf" />{p.name.en}
              </label>
            ))}
          </div>
        )}
        {area === 'districts' && (
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {DISTRICTS.map((d) => (
              <label key={d.id} className="flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-sm">
                <input type="checkbox" checked={n.districtIds.includes(d.id)} onChange={() => set('districtIds', toggle(n.districtIds, d.id))} className="accent-leaf" />{d.name.en}
              </label>
            ))}
          </div>
        )}
        {area !== 'all' && n[area === 'districts' ? 'districtIds' : 'provinces'].length === 0 && <p className="mt-2 text-sm text-grain">Nothing chosen yet: the notice will go to all of Pakistan.</p>}
        <FieldError id="n-area-err" message={errors['districtIds.0'] ?? errors['provinces.0']} />
      </fieldset>

      <fieldset>
        <legend className="mb-1 text-sm font-medium">Crops (optional)</legend>
        <p className="mb-2 text-xs text-muted">Farmers who grow these crops see it higher up. Leave empty if it is for everyone.</p>
        <div className="flex flex-wrap gap-2">
          {crops.data?.filter((c) => c.active).map((c) => (
            <label key={c.id} className="flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-sm">
              <input type="checkbox" checked={n.crops.includes(c.id)} onChange={() => set('crops', toggle(n.crops, c.id))} className="accent-leaf" />{c.name.en}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <TextField id="n-source" label="Source (who says so)" value={n.sourceName} onChange={(v) => set('sourceName', v)} error={errors.sourceName} max={NOTICE_LIMITS.sourceName} />
        <div>
          <label htmlFor="n-source-url" className="mb-1 block text-sm font-medium">Source link {n.type === 'scheme' ? '(required)' : '(optional)'}</label>
          <input id="n-source-url" type="url" inputMode="url" placeholder="https://" value={n.sourceUrl ?? ''} onChange={(e) => set('sourceUrl', e.target.value)} className={`${inputClass} ${errors.sourceUrl ? 'border-clay' : ''}`} aria-describedby={errors.sourceUrl ? 'n-source-url-err' : undefined} />
          <FieldError id="n-source-url-err" message={errors.sourceUrl} />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="n-start" className="mb-1 block text-sm font-medium">First day shown</label>
          <input id="n-start" type="date" value={n.startsOn} onChange={(e) => set('startsOn', e.target.value)} className={inputClass} />
          <FieldError id="n-start-err" message={errors.startsOn} />
        </div>
        <div>
          <label htmlFor="n-end" className="mb-1 block text-sm font-medium">Last day shown</label>
          <input id="n-end" type="date" min={n.startsOn} value={n.endsOn} onChange={(e) => set('endsOn', e.target.value)} className={`${inputClass} ${errors.endsOn ? 'border-clay' : ''}`} aria-describedby={errors.endsOn ? 'n-end-err' : undefined} />
          <FieldError id="n-end-err" message={errors.endsOn} />
        </div>
        <div>
          <label htmlFor="n-link" className="mb-1 block text-sm font-medium">Button in the app (optional)</label>
          <select id="n-link" value={n.link ?? ''} onChange={(e) => setN((x) => withLink(x, e.target.value))} className={inputClass}>
            <option value="">No button</option>
            {NOTICE_LINKS.map((l) => <option key={l} value={l}>Open {LINK_LABEL[l]}</option>)}
          </select>
        </div>
      </div>

      <div>
        <p className="mb-2 text-sm font-medium">Preview</p>
        <div className="grid gap-3 md:grid-cols-2"><Preview n={n} lang="en" /><Preview n={n} lang="ur" /></div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Publish'}</Button>
        <Button variant="secondary" onClick={() => submit('draft')} disabled={save.isPending}>Save as draft</Button>
        {problem && <Notice tone="error" live>{problem}</Notice>}
        {Object.keys(errors).length > 0 && <Notice tone="error" live>Some fields need fixing. See the messages next to them.</Notice>}
      </div>
    </form>
  );
}

function NoticeRow({ notice, today, onEdit }: { notice: AdminNoticeDto; today: string; onEdit: () => void }) {
  const qc = useQueryClient();
  const refresh = () => void qc.invalidateQueries({ queryKey: KEY });
  const toggle = useMutation({ mutationFn: () => api.updateNotice(notice.id, { ...inputOf(notice), status: notice.status === 'published' ? 'draft' : 'published' }), onSuccess: refresh });
  const del = useMutation({ mutationFn: () => api.deleteNotice(notice.id), onSuccess: refresh });
  const state = noticeState(notice, today);
  const problem = formError(toggle.error, fieldErrors(toggle.error)) ?? formError(del.error, {});
  const badge = STATE_BADGE[state];

  return (
    <li className="rounded-xl border border-line p-3">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-muted">
            {notice.urgent && <span className="me-1 inline-flex items-center gap-1 text-clay"><AlertTriangle aria-hidden="true" className="size-3.5" />Urgent ·</span>}
            {NOTICE_TYPE_LABEL[notice.type]} · {areaSummary(notice)}
          </p>
          <p className="font-semibold">{notice.title.en} <span lang="ur" dir="rtl" className="font-urdu font-normal text-muted">· {notice.title.ur}</span></p>
          <p className="text-sm text-muted">{formatDate(notice.startsOn)} – {formatDate(notice.endsOn)} · Source: {notice.sourceName} · Last change {formatDateTime(notice.updatedAt)} by {notice.updatedBy}</p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${badge.cls}`}>{badge.label}</span>
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        <Button variant="ghost" className="px-2 py-1" onClick={onEdit} aria-label={`Edit ${notice.title.en}`}><Pencil aria-hidden="true" className="size-4" />Edit</Button>
        <Button variant="ghost" className="px-2 py-1" onClick={() => toggle.mutate()} disabled={toggle.isPending} aria-label={`${notice.status === 'published' ? 'Unpublish' : 'Publish'} ${notice.title.en}`}>
          {notice.status === 'published' ? <><EyeOff aria-hidden="true" className="size-4" />Unpublish</> : <><Eye aria-hidden="true" className="size-4" />Publish</>}
        </Button>
        <Button variant="danger" className="px-2 py-1" onClick={() => { if (window.confirm(`Delete the notice "${notice.title.en}"? This cannot be undone.`)) del.mutate(); }} disabled={del.isPending} aria-label={`Delete ${notice.title.en}`}>
          <Trash2 aria-hidden="true" className="size-4" />Delete
        </Button>
      </div>
      {problem && <div className="mt-2"><Notice tone="error" live>{problem}</Notice></div>}
    </li>
  );
}

export function NoticesPage() {
  const today = todayInPakistan();
  const list = useQuery({ queryKey: KEY, queryFn: api.notices });
  const [editor, setEditor] = useState<{ id: string | null; initial: NoticeInput; nonce: number } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | NoticeState>('all');
  const formRef = useRef<HTMLDivElement>(null);

  const open = (id: string | null, initial: NoticeInput) => {
    setMessage(null);
    setEditor((e) => ({ id, initial, nonce: (e?.nonce ?? 0) + 1 }));
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const shown = list.data?.filter((n) => filter === 'all' || noticeState(n, today) === filter) ?? [];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-canopy">Kisan Board</h1>
          <p className="text-sm text-muted">Short, up-to-date notices for farmers. Each farmer sees notices for their own area first.</p>
        </div>
        {!editor && <Button onClick={() => open(null, blankNotice(today))}><Plus aria-hidden="true" className="size-4" />New notice</Button>}
      </div>

      {message && <Notice tone="success" live>{message}</Notice>}

      {editor && (
        <div ref={formRef}>
          <Card>
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-canopy">{editor.id ? 'Edit notice' : 'New notice'}</h2>
              <Button variant="secondary" onClick={() => setEditor(null)}>Close</Button>
            </div>
            <NoticeForm key={editor.nonce} initial={editor.initial} editingId={editor.id} onDone={(m) => { setEditor(null); setMessage(m); }} />
          </Card>
        </div>
      )}

      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-canopy">All notices</h2>
          <label className="flex items-center gap-2 text-sm">
            <span>Show</span>
            <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} className={`${inputClass} !w-auto`}>
              <option value="all">All</option>
              <option value="live">Live now</option>
              <option value="scheduled">Starts later</option>
              <option value="draft">Drafts</option>
              <option value="ended">Ended</option>
            </select>
          </label>
        </div>
        {list.isPending && <Spinner />}
        {list.isError && <Notice tone="error" live>Could not load the notices. Please refresh the page.</Notice>}
        {list.data && shown.length === 0 && <p className="py-6 text-center text-muted">{list.data.length === 0 ? 'No notices yet. Press "New notice" to write the first one.' : 'No notices match this filter.'}</p>}
        {shown.length > 0 && <ul className="space-y-2">{shown.map((n) => <NoticeRow key={n.id} notice={n} today={today} onEdit={() => open(n.id, inputOf(n))} />)}</ul>}
        <p className="mt-4 text-sm text-muted">Ended notices disappear from the app by themselves. They stay here until you delete them.</p>
      </Card>
    </>
  );
}
