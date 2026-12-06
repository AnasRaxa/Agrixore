import { useMutation } from '@tanstack/react-query';
import { Eye, EyeOff, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { MANDI_UNIT, type AdminCommodityDto, type CommodityInput, type MandiUnit } from '@agrixore/shared';
import { api } from '../api';
import { MANDI_UNITS, UNIT_LABEL, unitLabel, useCommodities, useRefreshCatalog } from '../catalog';
import { FieldError, NameFields, StatusBadge, fieldErrors, formError } from '../components/CatalogForm';
import { Button, Card, Notice, Spinner, inputClass } from '../components/ui';

const blank = (): CommodityInput => ({ name: { en: '', ur: '' }, unit: MANDI_UNIT, active: true });
const inputOf = (c: AdminCommodityDto): CommodityInput => ({ name: c.name, unit: c.unit as MandiUnit, active: c.active });

function UnitSelect({ id, value, onChange, error }: { id: string; value: MandiUnit; onChange: (u: MandiUnit) => void; error?: string }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">Price unit</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as MandiUnit)} className={inputClass} aria-describedby={error ? `${id}-err` : undefined}>
        {MANDI_UNITS.map((u) => <option key={u} value={u}>PKR {UNIT_LABEL[u]}</option>)}
      </select>
      <FieldError id={`${id}-err`} message={error} />
    </div>
  );
}

function AddCrop() {
  const refresh = useRefreshCatalog();
  const [form, setForm] = useState<CommodityInput>(blank);
  const [done, setDone] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: api.createCommodity,
    onSuccess: (c) => {
      setDone(`Added ${c.name.en}. Farmers will see it the next time their app refreshes.`);
      setForm(blank());
      refresh();
    },
    onMutate: () => setDone(null),
  });
  const errors = fieldErrors(add.error);
  const problem = formError(add.error, errors);

  return (
    <Card>
      <h2 className="text-lg font-bold text-canopy">Add a crop</h2>
      <p className="mb-4 text-sm text-muted">Give the name in English and in Urdu. Farmers see the name in the language they chose.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate(form);
        }}
        className="grid gap-3 sm:grid-cols-3 sm:items-start"
      >
        <NameFields idPrefix="new-crop" value={form.name} onChange={(name) => setForm({ ...form, name })} errors={errors} what="Crop" />
        <UnitSelect id="new-crop-unit" value={form.unit} onChange={(unit) => setForm({ ...form, unit })} error={errors.unit} />
        <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
          <Button type="submit" disabled={add.isPending}><Plus aria-hidden="true" className="size-4" />{add.isPending ? 'Adding…' : 'Add crop'}</Button>
          {done && <Notice tone="success" live>{done}</Notice>}
          {problem && <Notice tone="error" live>{problem}</Notice>}
        </div>
      </form>
    </Card>
  );
}

function CropRow({ crop }: { crop: AdminCommodityDto }) {
  const refresh = useRefreshCatalog();
  const [editing, setEditing] = useState<CommodityInput | null>(null);
  const save = useMutation({
    mutationFn: (input: CommodityInput) => api.updateCommodity(crop.id, input),
    onSuccess: () => {
      setEditing(null);
      refresh();
    },
  });
  const del = useMutation({ mutationFn: () => api.deleteCommodity(crop.id), onSuccess: refresh });
  const errors = fieldErrors(save.error);
  const problem = formError(save.error, errors) ?? formError(del.error, {});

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
          <NameFields idPrefix={`crop-${crop.id}`} value={editing.name} onChange={(name) => setEditing({ ...editing, name })} errors={errors} what="Crop" />
          <UnitSelect id={`crop-${crop.id}-unit`} value={editing.unit} onChange={(unit) => setEditing({ ...editing, unit })} error={errors.unit} />
          {crop.priceCount > 0 && editing.unit !== crop.unit && (
            <p className="text-sm text-grain sm:col-span-3">Prices already saved keep the unit they were saved with. New prices use the new unit.</p>
          )}
          <div className="flex flex-wrap gap-2 sm:col-span-3">
            <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button>
            <Button variant="secondary" onClick={() => { setEditing(null); save.reset(); }}>Cancel</Button>
            {problem && <Notice tone="error" live>{problem}</Notice>}
          </div>
        </form>
      </li>
    );
  }

  const toggle = () => save.mutate({ ...inputOf(crop), active: !crop.active });
  const confirmDelete = () => {
    if (window.confirm(`Delete the crop "${crop.name.en}"? This cannot be undone.`)) del.mutate();
  };

  return (
    <li className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line p-3 ${crop.active ? '' : 'bg-paper'}`}>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{crop.name.en} <span lang="ur" dir="rtl" className="font-urdu font-normal text-muted">· {crop.name.ur}</span></p>
        <p className="text-sm text-muted">PKR {unitLabel(crop.unit)} · {crop.priceCount} {crop.priceCount === 1 ? 'price' : 'prices'} saved</p>
      </div>
      <StatusBadge active={crop.active} />
      <div className="flex flex-wrap gap-1">
        <Button variant="ghost" className="px-2 py-1" onClick={() => setEditing(inputOf(crop))} aria-label={`Edit ${crop.name.en}`}><Pencil aria-hidden="true" className="size-4" />Edit</Button>
        <Button variant="ghost" className="px-2 py-1" onClick={toggle} disabled={save.isPending} aria-label={`${crop.active ? 'Hide' : 'Show'} ${crop.name.en}`}>
          {crop.active ? <><EyeOff aria-hidden="true" className="size-4" />Hide</> : <><Eye aria-hidden="true" className="size-4" />Show</>}
        </Button>
        <Button
          variant="danger"
          className="px-2 py-1"
          onClick={confirmDelete}
          disabled={crop.priceCount > 0 || del.isPending}
          title={crop.priceCount > 0 ? 'This crop has saved prices. Hide it instead.' : undefined}
          aria-label={`Delete ${crop.name.en}`}
        >
          <Trash2 aria-hidden="true" className="size-4" />Delete
        </Button>
      </div>
      {problem && <div className="w-full"><Notice tone="error" live>{problem}</Notice></div>}
    </li>
  );
}

export function CropsPage() {
  const crops = useCommodities();
  return (
    <>
      <div>
        <h1 className="text-2xl font-bold text-canopy">Crops</h1>
        <p className="text-sm text-muted">The crops you can enter mandi prices for. Hidden crops, and their prices, are not shown to farmers.</p>
      </div>
      <AddCrop />
      <Card>
        <h2 className="mb-4 text-lg font-bold text-canopy">All crops</h2>
        {crops.isPending && <Spinner />}
        {crops.isError && <Notice tone="error" live>Could not load the crops. Please refresh the page.</Notice>}
        {crops.data?.length === 0 && <p className="py-6 text-center text-muted">No crops yet. Add the first one above.</p>}
        {crops.data && crops.data.length > 0 && (
          <ul className="space-y-2">{crops.data.map((c) => <CropRow key={c.id} crop={c} />)}</ul>
        )}
        <p className="mt-4 text-sm text-muted">A crop with saved prices cannot be deleted, so price history is never lost. Hide it instead.</p>
      </Card>
    </>
  );
}
