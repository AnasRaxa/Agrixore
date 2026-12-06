import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Leaf } from 'lucide-react';
import { Button } from '../../components/Button';
import { Notice } from '../../components/Notice';
import type { ScanRecord } from '../../db/db';
import { showAsChosenCrop } from './analyze';

/** Tells the farmer what the crop check found and lets them see the result for their own crop choice instead. */
export function CropNotice({ scan }: { scan: ScanRecord }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const check = scan.cropCheck;
  if (!check) return null;
  const percent = Math.round((check.probability ?? 0) * 100);
  const chosen = t(`crops.${check.chosen}`);
  const detected = check.detected ? t(`crops.${check.detected}`) : '';
  const canOverride = !!scan.logits;

  async function override() {
    if (!scan) return;
    setFailed(!(await showAsChosenCrop(scan)));
  }

  const overrideButton = (label: string) =>
    canOverride && (
      <div className="mt-2 space-y-2">
        <Button variant="soft" className="w-full" onClick={() => void override()}>{label}</Button>
        {failed && <p className="text-sm">{t('result.crop.overrideFailed')}</p>}
      </div>
    );

  switch (check.verdict) {
    case 'switched':
      return (
        <Notice tone="warn" icon={<Leaf aria-hidden="true" className="size-5" />} title={t('result.crop.switchedTitle', { crop: detected })}>
          <p>{t('result.crop.switched', { chosen, crop: detected, percent })}</p>
          {overrideButton(t('result.crop.showAs', { crop: chosen }))}
        </Notice>
      );
    case 'notCrop':
      return (
        <Notice tone="warn" icon={<Leaf aria-hidden="true" className="size-5" />}>
          <p>{t('result.crop.notCrop')}</p>
          {overrideButton(t('result.crop.showAnyway'))}
        </Notice>
      );
    case 'detected':
      return <Notice icon={<Leaf aria-hidden="true" className="size-5" />}>{t('result.crop.detected', { crop: detected, percent })}</Notice>;
    case 'unclear':
      return <Notice icon={<Leaf aria-hidden="true" className="size-5" />}>{t('result.crop.unclear')}</Notice>;
    case 'overridden':
      return (
        <Notice tone="warn" icon={<Leaf aria-hidden="true" className="size-5" />}>
          {check.chosen === 'unknown' ? t('result.crop.overriddenAnyCrop') : t('result.crop.overridden', { chosen })}
        </Notice>
      );
    default:
      return null;
  }
}
