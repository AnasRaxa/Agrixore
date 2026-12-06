import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, KeyRound, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { formatPakPhone, type AdminFarmerDto } from '@agrixore/shared';
import { ApiError, api } from '../api';
import { districtLabel } from '../catalog';
import { Button, Card, Notice, Spinner, inputClass } from '../components/ui';
import { formatDateTime } from '../lib/format';
import { matchesFarmer } from '../lib/market';

function FarmerRow({ farmer }: { farmer: AdminFarmerDto }) {
  const qc = useQueryClient();
  const [newPassword, setNewPassword] = useState<string | null>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: ['market'] });
  const block = useMutation({ mutationFn: (blocked: boolean) => api.blockFarmer(farmer.id, blocked), onSuccess: refresh });
  const reset = useMutation({ mutationFn: () => api.resetFarmerPassword(farmer.id), onSuccess: (r) => setNewPassword(r.password) });
  const error = block.error ?? reset.error;
  const phone = formatPakPhone(farmer.phone);

  return (
    <li className={`rounded-xl border border-line p-3 ${farmer.blocked ? 'bg-paper' : ''}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{farmer.name} <span className="font-normal text-muted">· {phone}</span></p>
          <p className="text-sm text-muted">
            {districtLabel(farmer.districtId)} · {farmer.openAds} open {farmer.openAds === 1 ? 'ad' : 'ads'} · joined {formatDateTime(farmer.createdAt)}
            {farmer.lastLoginAt ? ` · last sign-in ${formatDateTime(farmer.lastLoginAt)}` : ''}
          </p>
        </div>
        {farmer.blocked && <span className="rounded-full bg-clay-tint px-2.5 py-1 text-xs font-semibold text-clay">Blocked</span>}
        <div className="flex flex-wrap gap-1">
          <Button
            variant="ghost"
            className="px-2 py-1"
            disabled={reset.isPending}
            onClick={() => { if (window.confirm(`Make a new password for ${farmer.name} (${phone})?\n\nFirst call ${phone} to check you are talking to the owner. Their old password and sign-ins stop working.`)) reset.mutate(); }}
          >
            <KeyRound aria-hidden="true" className="size-4" />New password
          </Button>
          {farmer.blocked ? (
            <Button variant="ghost" className="px-2 py-1" disabled={block.isPending} onClick={() => block.mutate(false)}><ShieldCheck aria-hidden="true" className="size-4" />Unblock</Button>
          ) : (
            <Button variant="danger" className="px-2 py-1" disabled={block.isPending} onClick={() => { if (window.confirm(`Block ${farmer.name}? They are signed out, cannot sign in, and their ads are hidden.`)) block.mutate(true); }}>
              <Ban aria-hidden="true" className="size-4" />Block
            </Button>
          )}
        </div>
      </div>
      {newPassword && (
        <div className="mt-2">
          <Notice tone="success" live>
            New password: <strong className="font-mono text-base tracking-wider">{newPassword}</strong>. Tell it to the farmer on the phone; it is shown only once. They can sign in with it straight away.
          </Notice>
        </div>
      )}
      {error && <div className="mt-2"><Notice tone="error" live>{error instanceof ApiError ? error.message : 'Something went wrong. Please try again.'}</Notice></div>}
    </li>
  );
}

export function FarmersPage() {
  const farmers = useQuery({ queryKey: ['market', 'farmers'], queryFn: api.farmers });
  const [query, setQuery] = useState('');
  const shown = farmers.data?.filter((f) => matchesFarmer(f, query)) ?? [];
  return (
    <>
      <div>
        <h1 className="text-2xl font-bold text-canopy">Farmers</h1>
        <p className="text-sm text-muted">Marketplace accounts. Farmers sign up with their phone number and a password (no SMS check yet).</p>
      </div>
      <Card>
        <label htmlFor="farmer-search" className="mb-1 block text-sm font-medium">Search by name or phone</label>
        <input id="farmer-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="0300 1234567" className={`${inputClass} mb-4 sm:max-w-sm`} />
        {farmers.isPending && <Spinner />}
        {farmers.isError && <Notice tone="error" live>Could not load the farmers. Please refresh the page.</Notice>}
        {farmers.data && shown.length === 0 && <p className="py-8 text-center text-muted">{farmers.data.length === 0 ? 'No farmer has signed up yet.' : 'No farmer matches this search.'}</p>}
        {shown.length > 0 && <ul className="space-y-2">{shown.map((f) => <FarmerRow key={f.id} farmer={f} />)}</ul>}
        <p className="mt-4 text-sm text-muted">Forgot password: there is no SMS yet, so a farmer asks you. Call the number on the account first, then give them a new password.</p>
      </Card>
    </>
  );
}
