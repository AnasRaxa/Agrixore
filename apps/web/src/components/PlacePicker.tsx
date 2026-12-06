import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LocateFixed } from 'lucide-react';
import { Button } from './Button';
import { Notice } from './Notice';
import { PLACES, gpsPlace, gpsProblem, type GpsProblem } from '../lib/locations';
import { useSettings, type Place } from '../db/settings';

/** GPS on phones can need a while for a first fix outdoors; reuse a fix up to 5 minutes old. */
const GPS_OPTIONS: PositionOptions = { enableHighAccuracy: true, timeout: 20_000, maximumAge: 300_000 };

export function PlacePicker({ value, onChange }: { value: Place | null; onChange: (place: Place) => void }) {
  const { t } = useTranslation();
  const lang = useSettings((s) => s.language);
  const [locating, setLocating] = useState(false);
  const [problem, setProblem] = useState<GpsProblem | null>(null);

  function locateMe() {
    setProblem(null);
    if (!window.isSecureContext || !('geolocation' in navigator)) {
      setProblem(gpsProblem(null, window.isSecureContext));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setLocating(false); onChange(gpsPlace(pos.coords.latitude, pos.coords.longitude)); },
      (err) => { setLocating(false); setProblem(gpsProblem(err.code, window.isSecureContext)); },
      GPS_OPTIONS,
    );
  }

  return (
    <div className="space-y-3">
      <Button variant="soft" className="w-full" onClick={locateMe} disabled={locating}>
        <LocateFixed aria-hidden="true" className="size-5" />
        {locating ? t('onboarding.locating') : t('onboarding.useGps')}
      </Button>
      {problem && <Notice tone="warn">{t(`place.error.${problem}`)}</Notice>}
      <label className="block">
        <span className="mb-1 block text-sm text-muted">{t('onboarding.pickPlace')}</span>
        <select
          className="min-h-12 w-full rounded-2xl border border-line bg-surface px-4 text-base"
          value={value?.source === 'list' ? value.id : ''}
          onChange={(e) => {
            const p = PLACES.find((x) => x.id === e.target.value);
            if (p) onChange({ ...p, source: 'list' });
          }}
        >
          <option value="" disabled>{t('onboarding.placeholder')}</option>
          {PLACES.map((p) => <option key={p.id} value={p.id}>{p.name[lang]}</option>)}
        </select>
      </label>
      {value?.source === 'gps' && <p className="text-sm text-muted">{value.name[lang]}</p>}
    </div>
  );
}
