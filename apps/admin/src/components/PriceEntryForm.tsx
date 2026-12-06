import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, History as HistoryIcon } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { todayInPakistan, type AdminCommodityDto, type AdminMarketDto, type AdminPriceDto, type PriceInput } from '@agrixore/shared';
import { ApiError, api } from '../api';
import { districtLabel, marketsByDistrict, unitLabel, useCommodities, useMarkets } from '../catalog';
import { draftFromPrevious, draftFromRecords, fillBlanks, isBlank, rowOf, rowsEqual, toBatch, type Draft, type RowDraft } from '../lib/entry';
import { formatDate } from '../lib/format';
import { Button, Card, Notice, Spinner, inputClass } from './ui';

export interface Target { market: string; date: string }

/** One crop per row: name, three prices, status. On a phone the name sits above a row of three inputs. */
const ROW = 'grid grid-cols-3 gap-x-2 gap-y-1 sm:grid-cols-[8rem_repeat(3,minmax(0,1fr))_8rem] sm:items-start sm:gap-x-3';

interface Props {
  target: Target;
  onTarget: (t: Target) => void;
  /** Changes when the person presses Edit in the history, so the grid reloads from saved data. */
  nonce: number;
  sectionRef: React.RefObject<HTMLElement | null>;
}

export function PriceEntryForm({ target, onTarget, nonce, sectionRef }: Props) {
  const { market, date } = target;
  const today = todayInPakistan();
  const dateProblem = !date ? 'Choose a date.' : date > today ? 'The date cannot be in the future.' : null;
  const commodities = useCommodities();
  const markets = useMarkets();
  const shownMarkets = markets.data?.filter((m) => m.active) ?? [];
  const shownCrops = commodities.data?.filter((c) => c.active) ?? [];
  const chosen = shownMarkets.find((m) => m.id === market);

  // All saved prices of the mandi (newest first), so the form can show the day's values and offer the previous ones.
  const history = useQuery({
    queryKey: ['prices', 'market', market],
    queryFn: () => api.prices({ market, limit: 200 }),
    enabled: !!chosen,
    refetchOnWindowFocus: false,
  });

  const loading = commodities.isPending || markets.isPending;
  const failed = commodities.isError || markets.isError;

  return (
    <Card>
      <section ref={sectionRef} aria-labelledby="set-prices" tabIndex={-1} className="outline-none">
        <h2 id="set-prices" className="text-lg font-bold text-canopy">Set prices</h2>
        <p className="mb-4 text-sm text-muted">Enter the prices you collected at one mandi on one market day.</p>

        {loading && <Spinner />}
        {failed && <Notice tone="error" live>Could not load the crops and mandis. Please refresh the page.</Notice>}
        {!loading && !failed && shownMarkets.length === 0 && (
          <Notice tone="warn">There are no mandis yet. <Link to="/mandis" className="font-semibold underline">Add a mandi</Link> first, then come back to enter its prices.</Notice>
        )}
        {!loading && !failed && shownMarkets.length > 0 && shownCrops.length === 0 && (
          <Notice tone="warn">All crops are hidden or deleted. <Link to="/crops" className="font-semibold underline">Add or show a crop</Link> first.</Notice>
        )}

        {!loading && !failed && shownMarkets.length > 0 && shownCrops.length > 0 && (
          <>
            <div className="mb-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="entry-market" className="mb-1 block text-sm font-medium">Mandi</label>
                <select id="entry-market" value={chosen ? market : ''} onChange={(e) => onTarget({ ...target, market: e.target.value })} className={inputClass}>
                  <option value="">Choose a mandi…</option>
                  {marketsByDistrict(shownMarkets).map((g) => (
                    <optgroup key={g.districtId} label={g.label}>
                      {g.markets.map((m) => <option key={m.id} value={m.id}>{m.name.en}</option>)}
                    </optgroup>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="entry-date" className="mb-1 block text-sm font-medium">Market date</label>
                <input id="entry-date" type="date" max={today} value={date} onChange={(e) => onTarget({ ...target, date: e.target.value })} className={inputClass} />
              </div>
            </div>

            {dateProblem && <Notice tone="warn" live>{dateProblem}</Notice>}
            {!chosen && !dateProblem && <p className="text-sm text-muted">Choose a mandi to start.</p>}
            {chosen && !dateProblem && history.isPending && <Spinner label="Loading saved prices" />}
            {chosen && !dateProblem && history.isError && <Notice tone="error" live>Could not load the saved prices. Please try again.</Notice>}
            {chosen && !dateProblem && history.data && (
              <EntryGrid key={`${market}|${date}|${nonce}|${shownCrops.map((c) => c.id).join()}`} market={chosen} date={date} crops={shownCrops} records={history.data.items} />
            )}
          </>
        )}
      </section>
    </Card>
  );
}

function EntryGrid({ market, date, crops, records }: { market: AdminMarketDto; date: string; crops: AdminCommodityDto[]; records: AdminPriceDto[] }) {
  const qc = useQueryClient();
  const ids = crops.map((c) => c.id);
  const saved = draftFromRecords(ids, records.filter((r) => r.marketDate === date));
  const previous = draftFromPrevious(ids, records, date);
  const [draft, setDraft] = useState<Draft>(saved);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const where = `${market.name.en} (${districtLabel(market.districtId)})`;

  // Only rows that are new or different from what is already saved get sent.
  const changed: Draft = {};
  for (const id of ids) if (!isBlank(rowOf(draft, id)) && !rowsEqual(rowOf(draft, id), rowOf(saved, id))) changed[id] = rowOf(draft, id);
  const changedCount = Object.keys(changed).length;
  const canFill = ids.some((id) => isBlank(rowOf(draft, id)) && !isBlank(rowOf(previous, id)));

  const save = useMutation({
    mutationFn: (prices: PriceInput[]) => api.savePrices({ prices }),
    onSuccess: (done) => {
      setErrors({});
      setMessage(`Saved ${done.length} ${done.length === 1 ? 'price' : 'prices'} for ${where} on ${formatDate(date)}.`);
      void qc.invalidateQueries({ queryKey: ['prices'] });
      void qc.invalidateQueries({ queryKey: ['summary'] });
      void qc.invalidateQueries({ queryKey: ['catalog'] }); // price counts
    },
    onError: (e, prices) => {
      setMessage(null);
      // Show the server's field messages on the right rows ("prices.2.modal" refers to the third price sent).
      const next: Record<string, string> = {};
      if (e instanceof ApiError) for (const d of e.details ?? []) {
        const i = Number(/^prices\.(\d+)\./.exec(d.path)?.[1]);
        const id = prices[i]?.commodityId;
        if (id) next[id] = d.message;
      }
      setErrors(next);
    },
  });

  const edit = (id: string, field: keyof RowDraft, value: string) => {
    setDraft((d) => ({ ...d, [id]: { ...rowOf(d, id), [field]: value } }));
    setErrors((e) => {
      const rest = { ...e };
      delete rest[id];
      return rest;
    });
    setMessage(null);
  };

  const submit = () => {
    const { prices, errors: found } = toBatch(ids, changed, market.id, date);
    setErrors(found);
    setMessage(null);
    if (Object.keys(found).length === 0 && prices.length > 0) save.mutate(prices);
  };

  const status = (id: string) => {
    const row = rowOf(draft, id);
    if (isBlank(row)) return isBlank(rowOf(saved, id)) ? '' : 'Not changed';
    if (isBlank(rowOf(saved, id))) return 'New';
    return rowsEqual(row, rowOf(saved, id)) ? 'Saved' : 'Changed';
  };

  const hasSaved = ids.some((id) => !isBlank(rowOf(saved, id)));
  const serverError = save.isError && Object.keys(errors).length === 0 ? (save.error instanceof ApiError ? save.error.message : 'Could not save. Please try again.') : null;

  return (
    <div>
      {hasSaved && <p className="mb-3 text-sm text-muted">Prices already saved for this day are filled in. Change a value and save to update it.</p>}
      {canFill && (
        <Button variant="secondary" className="mb-3 text-sm" onClick={() => setDraft((d) => fillBlanks(d, previous))}>
          <HistoryIcon aria-hidden="true" className="size-4" />Fill empty rows with the last saved prices
        </Button>
      )}

      <div role="group" aria-label={`Prices for ${where} on ${formatDate(date)}`}>
        <div className={`${ROW} hidden border-b border-line text-sm text-muted sm:grid`} aria-hidden="true">
          <span>Crop</span><span>Lowest</span><span>Typical</span><span>Highest</span><span>Status</span>
        </div>
        {crops.map((crop) => {
          const id = crop.id;
          const label = crop.name.en;
          const badge = (
            <>
              {status(id) === 'Saved' && <span className="inline-flex items-center gap-1 font-semibold text-leaf"><Check aria-hidden="true" className="size-4" />Saved</span>}
              {status(id) === 'New' && <span className="font-semibold text-canopy">New</span>}
              {status(id) === 'Changed' && <span className="font-semibold text-grain">Changed</span>}
              {status(id) === 'Not changed' && <span className="text-muted">Not changed</span>}
            </>
          );
          return (
            <div key={id} role="group" aria-labelledby={`c-${id}`} className={`${ROW} border-b border-line/60 py-3 last:border-0`}>
              <div className="col-span-3 flex items-center justify-between sm:col-span-1 sm:block sm:pt-1">
                <span>
                  <span id={`c-${id}`} className="block font-semibold">{label}</span>
                  <span className="block text-xs text-muted">PKR {unitLabel(crop.unit)}</span>
                </span>
                <span className="text-xs sm:hidden">{badge}</span>
              </div>
              {(['min', 'modal', 'max'] as const).map((field) => {
                const word = field === 'min' ? 'lowest' : field === 'modal' ? 'typical' : 'highest';
                return (
                  <div key={field}>
                    <span aria-hidden="true" className="mb-0.5 block text-xs capitalize text-muted sm:hidden">{word}</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      aria-label={`${label} ${word} price`}
                      aria-invalid={errors[id] ? true : undefined}
                      aria-describedby={errors[id] ? `err-${id}` : undefined}
                      value={rowOf(draft, id)[field]}
                      onChange={(e) => edit(id, field, e.target.value)}
                      className={`${inputClass} tabular-nums ${errors[id] ? 'border-clay' : ''}`}
                    />
                  </div>
                );
              })}
              <div className="col-span-3 text-xs sm:col-span-1 sm:pt-2.5">
                <span className="hidden sm:inline">{badge}</span>
                {errors[id] && <p id={`err-${id}`} role="alert" className="text-clay sm:mt-1">{errors[id]}</p>}
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-3 text-sm text-muted">Leave a row empty to skip that crop. Emptying a saved row does not delete it; use Delete in the history below.</p>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button onClick={submit} disabled={changedCount === 0 || save.isPending}>
          {save.isPending ? 'Saving…' : changedCount === 0 ? 'Nothing to save' : `Save ${changedCount} ${changedCount === 1 ? 'price' : 'prices'}`}
        </Button>
        {message && <Notice tone="success" live>{message}</Notice>}
        {serverError && <Notice tone="error" live>{serverError}</Notice>}
        {Object.keys(errors).length > 0 && <Notice tone="error" live>Some prices need fixing. See the messages next to them.</Notice>}
      </div>
    </div>
  );
}

