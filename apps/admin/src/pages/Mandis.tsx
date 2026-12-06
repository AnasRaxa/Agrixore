import { useMutation } from '@tanstack/react-query';
import { Eye, EyeOff, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { AdminMarketDto, MarketInput } from '@agrixore/shared';
import { api } from '../api';
import { DISTRICTS, marketsByDistrict, useMarkets, useRefreshCatalog } from '../catalog';
import { FieldError, NameFields, StatusBadge, fieldErrors, formError } from '../components/CatalogForm';
import { Button, Card, Notice, Spinner, inputClass } from '../components/ui';

const blank = (districtId = ''): MarketInput => ({ name: { en: '', ur: '' }, districtId, active: true });
const inputOf = (m: AdminMarketDto): MarketInput => ({ name: m.name, districtId: m.districtId, active: m.active });

function DistrictSelect({ id, value, onChange, error, disabled, hint }: { id: string; value: string; onChange: (d: string) => void; error?: string; disabled?: boolean; hint?: string }) {
  const describedBy = [error ? `${id}-err` : '', hint ? `${id}-hint` : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">District</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} className={`${inputClass} ${error ? 'border-clay' : ''}`} aria-describedby={describedBy}>
        <option value="">Choose a district…</option>
        {DISTRICTS.map((d) => <option key={d.id} value={d.id}>{d.name.en}</option>)}
      </select>
      {hint && <p id={`${id}-hint`} className="mt-1 text-xs text-muted">{hint}</p>}
      <FieldError id={`${id}-err`} message={error} />
    </div>
  );
}

function AddMandi() {
  const refresh = useRefreshCatalog();
  const [form, setForm] = useState<MarketInput>(blank);
  const [done, setDone] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: api.createMarket,
    onSuccess: (m) => {
      setDone(`Added ${m.name.en}. You can now enter its prices on the Mandi prices page.`);
      // Keep the district: several mandis of one district are often added together.
      setForm(blank(m.districtId));
      refresh();
    },
    onMutate: () => setDone(null),
  });
  const errors = fieldErrors(add.error);
  const problem = formError(add.error, errors);

  return (
    <Card>
      <h2 className="text-lg font-bold text-canopy">Add a mandi</h2>
      <p className="mb-4 text-sm text-muted">Use the name farmers know, in English and in Urdu, for example "Vehari Grain Market" and "وہاڑی غلہ منڈی".</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate(form);
        }}
        className="grid gap-3 sm:grid-cols-3 sm:items-start"
      >
        <DistrictSelect id="new-mandi-district" value={form.districtId} onChange={(districtId) => setForm({ ...form, districtId })} error={errors.districtId} />
        <NameFields idPrefix="new-mandi" value={form.name} onChange={(name) => setForm({ ...form, name })} errors={errors} what="Mandi" />
        <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
          <Button type="submit" disabled={add.isPending}><Plus aria-hidden="true" className="size-4" />{add.isPending ? 'Adding…' : 'Add mandi'}</Button>
          {done && <Notice tone="success" live>{done}</Notice>}
          {problem && <Notice tone="error" live>{problem}</Notice>}
        </div>
      </form>
      <p className="mt-3 text-xs text-muted">The district list is the app's current starter list. Ask the developers to add a district that is missing.</p>
    </Card>
  );
}

function MandiRow({ mandi }: { mandi: AdminMarketDto }) {
  const refresh = useRefreshCatalog();
  const [editing, setEditing] = useState<MarketInput | null>(null);
  const save = useMutation({
    mutationFn: (input: MarketInput) => api.updateMarket(mandi.id, input),
    onSuccess: () => {
      setEditing(null);
      refresh();
    },
  });
  const del = useMutation({ mutationFn: () => api.deleteMarket(mandi.id), onSuccess: refresh });
  const errors = fieldErrors(save.error);
  const problem = formError(save.error, errors) ?? formError(del.error, {});
  const locked = mandi.priceCount > 0;

  if (editing) {
    return (
      <li className="rounded-xl border border-leaf/40 p-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(editing);
          }}
          className="grid gap-3 sm:grid-cols-3 sm:items-start"
        >
          <DistrictSelect
            id={`mandi-${mandi.id}-district`}
            value={editing.districtId}
            onChange={(districtId) => setEditing({ ...editing, districtId })}
            error={errors.districtId}
            disabled={locked}
            hint={locked ? 'Fixed: this mandi already has prices.' : undefined}
          />
          <NameFields idPrefix={`mandi-${mandi.id}`} value={editing.name} onChange={(name) => setEditing({ ...editing, name })} errors={errors} what="Mandi" />
          <div className="flex flex-wrap gap-2 sm:col-span-3">
            <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button>
            <Button variant="secondary" onClick={() => { setEditing(null); save.reset(); }}>Cancel</Button>
            {problem && <Notice tone="error" live>{problem}</Notice>}
          </div>
        </form>
      </li>
    );
  }

  const toggle = () => save.mutate({ ...inputOf(mandi), active: !mandi.active });
  const confirmDelete = () => {
    if (window.confirm(`Delete the mandi "${mandi.name.en}"? This cannot be undone.`)) del.mutate();
  };

  return (
    <li className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line p-3 ${mandi.active ? '' : 'bg-paper'}`}>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{mandi.name.en} <span lang="ur" dir="rtl" className="font-urdu font-normal text-muted">· {mandi.name.ur}</span></p>
        <p className="text-sm text-muted">{mandi.priceCount} {mandi.priceCount === 1 ? 'price' : 'prices'} saved</p>
      </div>
      <StatusBadge active={mandi.active} />
      <div className="flex flex-wrap gap-1">
        <Button variant="ghost" className="px-2 py-1" onClick={() => setEditing(inputOf(mandi))} aria-label={`Edit ${mandi.name.en}`}><Pencil aria-hidden="true" className="size-4" />Edit</Button>
        <Button variant="ghost" className="px-2 py-1" onClick={toggle} disabled={save.isPending} aria-label={`${mandi.active ? 'Hide' : 'Show'} ${mandi.name.en}`}>
          {mandi.active ? <><EyeOff aria-hidden="true" className="size-4" />Hide</> : <><Eye aria-hidden="true" className="size-4" />Show</>}
        </Button>
        <Button
          variant="danger"
          className="px-2 py-1"
          onClick={confirmDelete}
          disabled={locked || del.isPending}
          title={locked ? 'This mandi has saved prices. Hide it instead.' : undefined}
          aria-label={`Delete ${mandi.name.en}`}
        >
          <Trash2 aria-hidden="true" className="size-4" />Delete
        </Button>
      </div>
      {problem && <div className="w-full"><Notice tone="error" live>{problem}</Notice></div>}
    </li>
  );
}

export function MandisPage() {
  const mandis = useMarkets();
  return (
    <>
      <div>
        <h1 className="text-2xl font-bold text-canopy">Mandis</h1>
        <p className="text-sm text-muted">The markets you collect prices from. Farmers see each price with its mandi and district, nearest first.</p>
      </div>
      <AddMandi />
      <Card>
        <h2 className="mb-4 text-lg font-bold text-canopy">All mandis</h2>
        {mandis.isPending && <Spinner />}
        {mandis.isError && <Notice tone="error" live>Could not load the mandis. Please refresh the page.</Notice>}
        {mandis.data?.length === 0 && <p className="py-6 text-center text-muted">No mandis yet. Add the first one above.</p>}
        {mandis.data && mandis.data.length > 0 && (
          <div className="space-y-5">
            {marketsByDistrict(mandis.data).map((g) => (
              <section key={g.districtId} aria-labelledby={`d-${g.districtId}`}>
                <h3 id={`d-${g.districtId}`} className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">{g.label}</h3>
                <ul className="space-y-2">{g.markets.map((m) => <MandiRow key={m.id} mandi={m} />)}</ul>
              </section>
            ))}
          </div>
        )}
        <p className="mt-4 text-sm text-muted">A mandi with saved prices cannot be deleted or moved to another district, so price history stays correct. Hide it instead.</p>
      </Card>
    </>
  );
}
