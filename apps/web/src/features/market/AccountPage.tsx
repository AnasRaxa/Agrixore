import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation } from '@tanstack/react-query';
import { ChevronLeft, LogOut, Trash2, WifiOff } from 'lucide-react';
import { AD_LIMITS, DISTRICTS, formatPakPhone, normalizePakPhone, type FarmerAccountDto } from '@agrixore/shared';
import { Button } from '../../components/Button';
import { Chip } from '../../components/Chip';
import { Notice } from '../../components/Notice';
import { useSettings } from '../../db/settings';
import { useOnline } from '../../lib/online';
import { MarketError, errorKey } from './api';
import { DistrictSelect, districtName, inputClass } from './parts';
import { deleteAccount, signIn, signOut, signUp, updateProfile, useAccount } from './useAccount';

/** Only paths inside the marketplace or the Kisan Community, so a link cannot send the farmer somewhere else after signing in. */
const safeNext = (next: string | null) => (next && /^\/(market|community)(\/[\w/-]*)?$/.test(next) ? next : '/market');

function PasswordInput({ id, value, onChange, autoComplete, invalid }: { id: string; value: string; onChange: (v: string) => void; autoComplete: string; invalid?: boolean }) {
  const { t } = useTranslation();
  const [show, setShow] = useState(false);
  return (
    <>
      <input id={id} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} aria-invalid={invalid} className={inputClass} dir="ltr" />
      <label className="mt-1 flex min-h-12 items-center gap-2 text-sm"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="size-5 accent-leaf" />{t('market.account.showPassword')}</label>
    </>
  );
}

function SignInForm({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const go = useMutation({ mutationFn: () => signIn({ phone, password }), onSuccess: onDone });
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const bad = !normalizePakPhone(phone) ? 'market.errors.phone' : !password ? 'market.errors.passwordEmpty' : null;
        setProblem(bad);
        if (!bad) go.mutate();
      }}
    >
      <div>
        <label htmlFor="si-phone" className="mb-1 block font-semibold">{t('market.account.phone')}</label>
        <input id="si-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="0300 1234567" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} dir="ltr" />
      </div>
      <div>
        <label htmlFor="si-password" className="mb-1 block font-semibold">{t('market.account.password')}</label>
        <PasswordInput id="si-password" value={password} onChange={setPassword} autoComplete="current-password" />
      </div>
      {problem && <Notice tone="warn">{t(problem)}</Notice>}
      {go.isError && <Notice tone="warn">{t(errorKey(go.error))}</Notice>}
      <Button type="submit" className="w-full" disabled={go.isPending}>{go.isPending ? t('common.loading') : t('market.signIn')}</Button>
      <p className="text-sm text-muted">{t('market.account.forgot')}</p>
    </form>
  );
}

function SignUpForm({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const place = useSettings((s) => s.place);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [districtId, setDistrictId] = useState(place?.source === 'list' && DISTRICTS.some((d) => d.id === place.id) ? place.id : '');
  const [problems, setProblems] = useState<string[]>([]);
  const go = useMutation({ mutationFn: () => signUp({ name: name.trim(), phone, password, districtId }), onSuccess: onDone });
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const found = [
          name.trim().length < 2 ? 'market.errors.name' : '',
          !normalizePakPhone(phone) ? 'market.errors.phone' : '',
          password.length < AD_LIMITS.passwordMin ? 'market.errors.password' : '',
          !districtId ? 'market.form.errors.district' : '',
        ].filter(Boolean);
        setProblems(found);
        if (found.length === 0) go.mutate();
      }}
    >
      <div>
        <label htmlFor="su-name" className="mb-1 block font-semibold">{t('market.account.name')}</label>
        <input id="su-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={AD_LIMITS.name} className={inputClass} />
      </div>
      <div>
        <label htmlFor="su-phone" className="mb-1 block font-semibold">{t('market.account.phone')}</label>
        <input id="su-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="0300 1234567" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} dir="ltr" />
        <p className="mt-1 text-sm text-muted">{t('market.account.phoneNote')}</p>
      </div>
      <div>
        <label htmlFor="su-password" className="mb-1 block font-semibold">{t('market.account.newPassword')}</label>
        <PasswordInput id="su-password" value={password} onChange={setPassword} autoComplete="new-password" />
        <p className="text-sm text-muted">{t('market.account.passwordNote', { min: AD_LIMITS.passwordMin })}</p>
      </div>
      <DistrictSelect id="su-district" value={districtId} onChange={setDistrictId} label={t('market.account.district')} emptyLabel={t('market.account.chooseDistrict')} />
      {problems.length > 0 && <Notice tone="warn"><ul className="list-disc ps-5">{problems.map((p) => <li key={p}>{t(p, { min: AD_LIMITS.passwordMin })}</li>)}</ul></Notice>}
      {go.isError && <Notice tone="warn">{t(errorKey(go.error))}</Notice>}
      <Button type="submit" className="w-full" disabled={go.isPending}>{go.isPending ? t('common.loading') : t('market.account.create')}</Button>
    </form>
  );
}

function SignedIn({ account }: { account: FarmerAccountDto }) {
  const { t } = useTranslation();
  const lang = useSettings((s) => s.language);
  const online = useOnline();
  const navigate = useNavigate();
  const [name, setName] = useState(account.name);
  const [districtId, setDistrictId] = useState(account.districtId);
  const [password, setPassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const save = useMutation({ mutationFn: () => updateProfile({ name: name.trim(), districtId }) });
  const del = useMutation({ mutationFn: () => deleteAccount(password), onSuccess: () => navigate('/market', { replace: true }) });
  const changed = name.trim() !== account.name || districtId !== account.districtId;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-line bg-surface p-4">
        <p dir="auto" className="text-lg font-bold text-canopy">{account.name}</p>
        <p className="tabular-nums text-muted" dir="ltr">{formatPakPhone(account.phone)}</p>
        <p className="text-muted">{districtName(account.districtId, lang)}</p>
      </div>

      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim().length >= 2) save.mutate();
        }}
      >
        <h2 className="font-bold text-canopy">{t('market.account.edit')}</h2>
        <div>
          <label htmlFor="ac-name" className="mb-1 block font-semibold">{t('market.account.name')}</label>
          <input id="ac-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={AD_LIMITS.name} className={inputClass} />
        </div>
        <DistrictSelect id="ac-district" value={districtId} onChange={setDistrictId} label={t('market.account.district')} />
        {save.isSuccess && !changed && <Notice>{t('market.account.saved')}</Notice>}
        {save.isError && <Notice tone="warn">{t(errorKey(save.error))}</Notice>}
        <Button type="submit" variant="soft" disabled={!online || !changed || save.isPending}>{t('common.save')}</Button>
      </form>

      <Button variant="soft" className="w-full sm:w-auto" onClick={() => void signOut().then(() => navigate('/market'))}><LogOut aria-hidden="true" className="size-5 rtl:-scale-x-100" />{t('market.account.signOut')}</Button>

      <div className="border-t border-line pt-4">
        {!deleting ? (
          <Button variant="ghost" className="text-clay" onClick={() => setDeleting(true)}><Trash2 aria-hidden="true" className="size-5" />{t('market.account.delete')}</Button>
        ) : (
          <form
            className="space-y-3 rounded-2xl border border-clay/40 bg-clay-tint/30 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (password) del.mutate();
            }}
          >
            <p className="font-semibold text-clay">{t('market.account.deleteWarning')}</p>
            <div>
              <label htmlFor="del-password" className="mb-1 block font-semibold">{t('market.account.password')}</label>
              <PasswordInput id="del-password" value={password} onChange={setPassword} autoComplete="current-password" />
            </div>
            {del.isError && <Notice tone="warn">{t(del.error instanceof MarketError && del.error.code === 'INVALID_CREDENTIALS' ? 'market.errors.wrongPassword' : errorKey(del.error))}</Notice>}
            <div className="flex gap-2">
              <Button type="submit" variant="danger" disabled={!online || !password || del.isPending}>{t('market.account.deleteConfirm')}</Button>
              <Button variant="ghost" onClick={() => setDeleting(false)}>{t('common.cancel')}</Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export function AccountPage() {
  const { t } = useTranslation();
  const online = useOnline();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { ready, account } = useAccount();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const next = safeNext(params.get('next'));
  const done = () => navigate(next, { replace: true });

  return (
    <section className="mx-auto max-w-md space-y-4 pt-2">
      <Link to="/market" className="inline-flex min-h-12 items-center gap-1 font-semibold text-leaf"><ChevronLeft aria-hidden="true" className="size-5 rtl:rotate-180" />{t('market.back')}</Link>
      <h1 className="text-2xl font-bold text-canopy">{t('market.account.title')}</h1>
      {!ready && <p role="status" className="py-6 text-center text-muted">{t('common.loading')}</p>}
      {ready && account && <SignedIn account={account} />}
      {ready && !account && (
        <>
          <p className="text-muted">{t('market.account.why')}</p>
          <div className="flex gap-2" role="group" aria-label={t('market.account.title')}>
            <Chip selected={mode === 'signin'} onClick={() => setMode('signin')}>{t('market.signIn')}</Chip>
            <Chip selected={mode === 'signup'} onClick={() => setMode('signup')}>{t('market.account.create')}</Chip>
          </div>
          {!online && <Notice icon={<WifiOff aria-hidden="true" className="size-5" />}>{t('market.account.offline')}</Notice>}
          {mode === 'signin' ? <SignInForm onDone={done} /> : <SignUpForm onDone={done} />}
        </>
      )}
    </section>
  );
}
