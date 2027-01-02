import { useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { CROPS } from '@agrixore/shared';
import { Button } from '../../components/Button';
import { db, type FieldRecord } from '../../db/db';
import { todayInKarachi } from '../../lib/format';
import { newId } from '../../lib/id';

const input = 'mt-1 block min-h-12 w-full rounded-xl border border-line bg-surface px-3';

export function FieldsPage() {
  const { t } = useTranslation();
  const fields = useLiveQuery(() => db.fields.toArray(), []);
  const today = todayInKarachi();
  const [name, setName] = useState('');
  const [crop, setCrop] = useState<string>('wheat');
  const [sownOn, setSownOn] = useState(today);
  const [area, setArea] = useState('');
  const [unit, setUnit] = useState<FieldRecord['unit']>('acre');

  async function add(e: FormEvent) {
    e.preventDefault();
    const size = Number(area);
    if (!name.trim() || !(size > 0) || !sownOn) return;
    await db.fields.add({ id: newId(), name: name.trim(), crop, sownOn, area: size, unit });
    setName('');
    setArea('');
  }

  const daysSince = (date: string) => Math.max(0, Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000));

  return (
    <section className="space-y-4 pt-2">
      <h1 className="text-2xl font-bold text-canopy">{t('fields.title')}</h1>
      <ul className="space-y-3">
        {fields?.map((f) => (
          <li key={f.id} className="rounded-2xl border border-line bg-surface p-4">
            <p className="font-semibold text-canopy">{f.name}</p>
            <p>{t(`crops.${f.crop}`)} · {f.area} {t(`fields.${f.unit}`)}</p>
            <p className="text-muted">{t('fields.days', { days: daysSince(f.sownOn) })}</p>
            <Button variant="danger" onClick={() => window.confirm(t('fields.confirmDelete')) && void db.fields.delete(f.id)}>{t('fields.delete')}</Button>
          </li>
        ))}
      </ul>
      <form onSubmit={(e) => void add(e)} className="space-y-3">
        <label className="block">{t('fields.name')}<input className={input} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required /></label>
        <label className="block">{t('fields.crop')}
          <select className={input} value={crop} onChange={(e) => setCrop(e.target.value)}>
            {CROPS.map((c) => <option key={c} value={c}>{t(`crops.${c}`)}</option>)}
          </select>
        </label>
        <label className="block">{t('fields.sownOn')}<input type="date" className={input} value={sownOn} max={today} onChange={(e) => setSownOn(e.target.value)} required /></label>
        <label className="block">{t('fields.area')}<input type="number" inputMode="decimal" min="0.1" step="any" className={input} value={area} onChange={(e) => setArea(e.target.value)} required /></label>
        <label className="block">{t('fields.unit')}
          <select className={input} value={unit} onChange={(e) => setUnit(e.target.value as FieldRecord['unit'])}>
            <option value="acre">{t('fields.acre')}</option>
            <option value="kanal">{t('fields.kanal')}</option>
          </select>
        </label>
        <Button type="submit">{t('fields.add')}</Button>
      </form>
    </section>
  );
}
