import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Flag, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { AD_LIMITS, type AdminAdDto } from '@agrixore/shared';
import { AD_VIEWS, ApiError, api, photoUrl, type AdView } from '../api';
import { districtLabel } from '../catalog';
import { Button, Card, Notice, Spinner, inputClass } from '../components/ui';
import { formatDateTime } from '../lib/format';
import { CATEGORY_LABEL, KIND_LABEL, QUICK_REJECT_REASONS, REASON_LABEL, STATUS_LABEL, VIEW_LABEL, priceLabel, sellerLabel } from '../lib/market';

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');

function RejectForm({ onSend, onCancel, pending }: { onSend: (reason: string) => void; onCancel: () => void; pending: boolean }) {
  const [reason, setReason] = useState('');
  const ok = reason.trim().length >= 3;
  return (
    <form
      className="mt-3 space-y-2 rounded-xl border border-clay/30 bg-clay-tint/30 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) onSend(reason.trim());
      }}
    >
      <label htmlFor="reject-reason" className="block text-sm font-medium">Why is it not approved? The seller sees this.</label>
      <div className="flex flex-wrap gap-1">
        {QUICK_REJECT_REASONS.map((r) => (
          <button key={r} type="button" onClick={() => setReason(r)} className="rounded-lg border border-line bg-surface px-2 py-1 text-xs hover:border-leaf">{r}</button>
        ))}
      </div>
      <textarea id="reject-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={AD_LIMITS.rejectReason} rows={2} className={inputClass} />
      <div className="flex gap-2">
        <Button type="submit" variant="danger" disabled={!ok || pending}>{pending ? 'Sending…' : 'Reject ad'}</Button>
        <Button variant="secondary" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

function AdItem({ ad, view }: { ad: AdminAdDto; view: AdView }) {
  const qc = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const done = () => void qc.invalidateQueries({ queryKey: ['market'] });
  const approve = useMutation({ mutationFn: () => api.approveAd(ad.id), onSuccess: done });
  const reject = useMutation({ mutationFn: (reason: string) => api.rejectAd(ad.id, reason), onSuccess: () => { setRejecting(false); done(); } });
  const del = useMutation({ mutationFn: () => api.deleteAd(ad.id), onSuccess: done });
  const error = approve.error ?? reject.error ?? del.error;
  const reported = ad.reports.length > 0;
  const canApprove = ad.status === 'pending' || ad.status === 'rejected' || (reported && (ad.status === 'live' || ad.status === 'expired'));

  return (
    <li className="rounded-2xl border border-line p-4">
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="flex shrink-0 gap-2 sm:w-56 sm:flex-col">
          {ad.photoIds.map((p, i) => (
            <a key={p} href={photoUrl(p)} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-line bg-paper" aria-label={`Open photo ${i + 1} of ${ad.title}`}>
              <img src={photoUrl(p)} alt="" loading="lazy" className={`w-full object-cover ${i === 0 ? 'aspect-[4/3]' : 'hidden aspect-[4/3] sm:block sm:aspect-[3/1]'}`} />
            </a>
          ))}
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="rounded-full bg-tint px-2.5 py-1 text-canopy">{CATEGORY_LABEL[ad.category]}</span>
            <span className="rounded-full bg-paper px-2.5 py-1 text-muted">{KIND_LABEL[ad.kind]}</span>
            {view === 'all' && <span className="rounded-full border border-line px-2.5 py-1">{STATUS_LABEL[ad.status]}</span>}
            {ad.hiddenForReview && <span className="rounded-full bg-clay px-2.5 py-1 text-white">Hidden after reports</span>}
            {ad.sellerBlocked && <span className="rounded-full bg-clay-tint px-2.5 py-1 text-clay">Seller blocked</span>}
          </div>
          <h3 className="break-words text-lg font-bold text-canopy">{ad.title}</h3>
          <p className="font-semibold">{priceLabel(ad)}</p>
          {ad.description && <p className="whitespace-pre-line break-words text-sm">{ad.description}</p>}
          <p className="text-sm text-muted">{districtLabel(ad.districtId)}{ad.place ? ` · ${ad.place}` : ''} · {ad.whatsapp ? 'Takes WhatsApp' : 'Calls only'}</p>
          <p className="text-sm"><span className="text-muted">Seller:</span> {sellerLabel(ad)}</p>
          <p className="text-xs text-muted">
            Sent {formatDateTime(ad.updatedAt)}{ad.postedAt ? ` · first approved ${formatDateTime(ad.postedAt)}` : ''}{ad.expiresAt && ad.status !== 'pending' ? ` · shown until ${formatDateTime(ad.expiresAt)}` : ''}
          </p>
          {ad.rejectReason && ad.status === 'rejected' && <p className="text-sm text-clay">Rejected: {ad.rejectReason}</p>}
          {reported && (
            <div className="rounded-xl bg-grain-tint/60 p-3 text-sm">
              <p className="flex items-center gap-1 font-semibold text-grain"><Flag aria-hidden="true" className="size-4" />{ad.reports.length} {ad.reports.length === 1 ? 'report' : 'reports'}</p>
              <ul className="mt-1 list-disc space-y-0.5 ps-5">
                {ad.reports.map((r, i) => <li key={i}>{REASON_LABEL[r.reason]}{r.note ? `: "${r.note}"` : ''} <span className="text-muted">({formatDateTime(r.at)})</span></li>)}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap gap-2 pt-2">
            {canApprove && (
              <Button onClick={() => approve.mutate()} disabled={approve.isPending}>
                <Check aria-hidden="true" className="size-4" />{reported && ad.status !== 'pending' ? 'Keep ad (clear reports)' : 'Approve'}
              </Button>
            )}
            {ad.status !== 'closed' && ad.status !== 'rejected' && !rejecting && (
              <Button variant="secondary" onClick={() => setRejecting(true)}><X aria-hidden="true" className="size-4" />Reject</Button>
            )}
            <Button variant="danger" onClick={() => { if (window.confirm(`Delete the ad "${ad.title}" and its photos? This cannot be undone.`)) del.mutate(); }} disabled={del.isPending}>
              <Trash2 aria-hidden="true" className="size-4" />Delete
            </Button>
          </div>
          {rejecting && <RejectForm onSend={(r) => reject.mutate(r)} onCancel={() => setRejecting(false)} pending={reject.isPending} />}
          {error && <Notice tone="error" live>{errorText(error)}</Notice>}
        </div>
      </div>
    </li>
  );
}

export function MarketplacePage() {
  const [view, setView] = useState<AdView>('pending');
  const ads = useQuery({ queryKey: ['market', 'ads', view], queryFn: () => api.marketAds(view) });
  return (
    <>
      <div>
        <h1 className="text-2xl font-bold text-canopy">Marketplace</h1>
        <p className="text-sm text-muted">Farmers' ads for seeds, fertiliser, tools and machinery. Every new or edited ad waits here until you approve it.</p>
      </div>
      <Notice tone="warn">
        Approve only ads for real farm items with a clear photo and price. Reject pesticides and medicines (not allowed yet), offers that look like scams (for example a very low price or a request to pay in advance), and anything not about farming.
      </Notice>
      <Card>
        <div role="tablist" aria-label="Ads" className="mb-4 flex flex-wrap gap-1">
          {AD_VIEWS.map((v) => (
            <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)} className={`rounded-xl px-3 py-2 text-sm font-semibold ${view === v ? 'bg-leaf text-white' : 'text-canopy hover:bg-tint'}`}>
              {VIEW_LABEL[v]}
            </button>
          ))}
        </div>
        {ads.isPending && <Spinner />}
        {ads.isError && <Notice tone="error" live>Could not load the ads. Please refresh the page.</Notice>}
        {ads.data?.length === 0 && <p className="py-8 text-center text-muted">{view === 'pending' ? 'No ads are waiting. All caught up.' : 'No ads here.'}</p>}
        {ads.data && ads.data.length > 0 && <ul className="space-y-3">{ads.data.map((a) => <AdItem key={a.id} ad={a} view={view} />)}</ul>}
      </Card>
    </>
  );
}
