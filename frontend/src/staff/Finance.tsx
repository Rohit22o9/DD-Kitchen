import React, { useEffect, useId, useState } from 'react';
import { Plus, Sparkles, Trash2, Upload } from 'lucide-react';
import { api, formatDateTime, formatDisplayDate, formatMoney } from '../services/api';
import type { BankReconcileResult, Invoice } from '../types';
import { INVOICE_KINDS, invoiceStatus } from '../lib/booking';
import { go, useRoute } from '../lib/route';
import { useDebounced, useLoad } from '../lib/useLoad';
import { Alert, Badge, Button, buttonClass, Card, Checkbox, DataTable, Dialog, Empty, errorText, Loaded, PageHeader, Pager, SearchBox, Tabs, TextArea, TextField, useFeedback } from '../ui';
import { InvoiceDocument, PrintInvoice } from '../invoice/InvoiceDocument';
import { useStaff } from './context';
import { PaymentDialog } from './shared';

const round = (n: number) => Math.round(n * 100) / 100;

export const Finance: React.FC = () => {
  const { version, changed } = useStaff();
  const { params } = useRoute();
  const ref = params.get('ref') || '';
  const view = params.get('view') === 'bonds' ? 'bonds' : 'invoices';
  const [status, setStatus] = useState('all');
  const [bond, setBond] = useState('held');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'import' | 'custom' | 'ask' | null>(null);
  const term = useDebounced(search.trim());
  const summary = useLoad(() => api.invoiceSummary(), [version]);
  const list = useLoad(
    () => api.invoices({ page, search: term, ref, ...(view === 'bonds' ? { bond: ref ? undefined : bond } : { status: status === 'all' || ref ? undefined : status }) }),
    [page, term, ref, view, status, bond, version]
  );
  // A link from a booking opens its invoice straight away.
  const first = ref && !list.loading ? list.data?.items[0]?.invoice_number : undefined;
  useEffect(() => {
    if (first) setOpen(first);
  }, [first]);

  return (
    <>
      <PageHeader
        title="Invoices and bonds"
        actions={
          <>
            <Button variant="secondary" onClick={() => setDialog('ask')}><Sparkles className="h-4 w-4" aria-hidden /> Ask a question</Button>
            <Button variant="secondary" onClick={() => setDialog('import')}><Upload className="h-4 w-4" aria-hidden /> Import bank statement</Button>
            <Button onClick={() => setDialog('custom')}><Plus className="h-4 w-4" aria-hidden /> Other invoice</Button>
          </>
        }
      />
      <div className="mb-6">
        <Loaded state={summary} rows={1}>
          {(s) => (
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line lg:grid-cols-4">
              {[
                ['Unpaid', formatMoney(s.outstanding_amount), `${s.outstanding_count} invoice${s.outstanding_count === 1 ? '' : 's'}`],
                ['Overdue', formatMoney(s.overdue_amount), `${s.overdue_count} invoice${s.overdue_count === 1 ? '' : 's'}`],
                ['Received this month', formatMoney(s.revenue_this_month), `includes ${formatMoney(s.gst_this_month)} GST`],
                ['Bonds held', formatMoney(s.bonds_held), `${s.bonds_held_count} to return after inspection`],
              ].map(([k, v, note]) => (
                <div key={k} className="bg-white p-4"><dt className="text-sm text-brand-muted">{k}</dt><dd className="mt-1 text-xl font-bold">{v}</dd><dd className="text-xs text-brand-muted">{note}</dd></div>
              ))}
            </dl>
          )}
        </Loaded>
      </div>
      <div className="mb-3"><Tabs label="Section" value={view} onChange={(v) => { setPage(1); go(v === 'bonds' ? 'admin/finance?view=bonds' : 'admin/finance'); }} items={[{ value: 'invoices', label: 'Invoices' }, { value: 'bonds', label: 'Bonds' }]} /></div>
      {ref ? (
        <Alert className="mb-4">Showing {ref} only. <a className="font-semibold underline" href={view === 'bonds' ? '#admin/finance?view=bonds' : '#admin/finance'}>Show all</a></Alert>
      ) : (
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {view === 'invoices' ? (
            <Tabs label="Status" value={status} onChange={(v) => { setStatus(v); setPage(1); }} items={[{ value: 'all', label: 'All' }, { value: 'pending', label: 'Unpaid' }, { value: 'overdue', label: 'Overdue' }, { value: 'paid', label: 'Paid' }, { value: 'void', label: 'Void' }]} />
          ) : (
            <Tabs label="Bond status" value={bond} onChange={(v) => { setBond(v); setPage(1); }} items={[{ value: 'held', label: 'Held' }, { value: 'settled', label: 'Settled' }]} />
          )}
          <SearchBox label="Search invoices" placeholder="Number, booking, customer" value={search} onChange={(v) => { setSearch(v); setPage(1); }} />
        </div>
      )}
      <Card flush>
        <Loaded state={list}>
          {(d) =>
            d.items.length ? (
              <>
                <DataTable<Invoice>
                  caption={view === 'bonds' ? 'Bonds' : 'Invoices'}
                  rows={d.items}
                  rowKey={(i) => i.invoice_number}
                  onOpen={(i) => setOpen(i.invoice_number)}
                  columns={[
                    { header: 'Invoice', cell: (i) => i.invoice_number },
                    { header: 'Customer', cell: (i) => i.business_name || i.customer_name },
                    { header: 'For', cell: (i) => <>{INVOICE_KINDS[i.booking_type || ''] || 'Other'}{i.booking_reference && <span className="block text-xs text-brand-muted">{i.booking_reference}</span>}</> },
                    ...(view === 'bonds'
                      ? [
                          { header: 'Bond', right: true, cell: (i: Invoice) => formatMoney(i.security_deposit) },
                          { header: 'Status', cell: (i: Invoice) => (i.bond_settled_at ? <>Returned {formatMoney(i.bond_refunded)}{i.bond_forfeited ? `, kept ${formatMoney(i.bond_forfeited)}` : ''}</> : i.status === 'paid' ? <Badge tone="blue">Held</Badge> : <Badge>Not paid</Badge>) },
                        ]
                      : [
                          { header: 'Due', cell: (i: Invoice) => <span className="whitespace-nowrap">{formatDisplayDate(i.due_date)}</span> },
                          { header: 'Status', cell: (i: Invoice) => { const s = invoiceStatus(i); return <Badge tone={s.tone}>{s.label}</Badge>; } },
                          { header: 'Amount', right: true, cell: (i: Invoice) => formatMoney(i.amount_payable) },
                        ]),
                  ]}
                />
                <Pager page={d.page} pages={d.pages} total={d.total} noun="invoice" onPage={setPage} />
              </>
            ) : (
              <Empty title={term || ref ? 'No invoices match' : view === 'bonds' ? 'No bonds here' : 'No invoices here'}>{!term && !ref && view === 'invoices' && 'An invoice is issued when a booking is approved.'}</Empty>
            )
          }
        </Loaded>
      </Card>
      {open && <InvoicePanel key={open} number={open} onClose={() => { setOpen(null); if (ref) go(view === 'bonds' ? 'admin/finance?view=bonds' : 'admin/finance', { replace: true }); }} />}
      {dialog === 'import' && <BankImport onClose={() => setDialog(null)} onApplied={changed} />}
      {dialog === 'custom' && <CustomInvoice onClose={() => setDialog(null)} onCreated={(i) => { setDialog(null); changed(); setOpen(i.invoice_number); }} />}
      {dialog === 'ask' && <Assistant onClose={() => setDialog(null)} />}
    </>
  );
};

const InvoicePanel: React.FC<{ number: string; onClose: () => void }> = ({ number, onClose }) => {
  const { changed, config } = useStaff();
  const { confirm } = useFeedback();
  const state = useLoad(() => api.invoice(number), [number]);
  const [dialog, setDialog] = useState<'pay' | 'refund' | 'bond' | null>(null);
  const i = state.data;
  const saved = (x: Invoice) => {
    state.setData(x);
    changed();
  };
  const unpaid = i && (i.status === 'pending' || i.status === 'overdue');
  const refundable = i ? round(i.total_amount - (i.refunded_amount || 0)) : 0;
  return (
    <Dialog
      title={number}
      size="lg"
      onClose={onClose}
      footer={
        i && (
          <>
            <PrintInvoice invoice={i} />
            {unpaid && (
              <>
                <Button
                  variant="ghost"
                  className="text-red-700 hover:bg-red-50"
                  onClick={() => confirm({ title: 'Void this invoice?', body: i.booking_reference ? 'This also cancels the booking and frees its time. This cannot be undone.' : 'This cannot be undone. Issue a new invoice if you need one.', input: { label: 'Reason', required: true }, confirm: 'Void invoice', danger: true, run: async (r) => saved(await api.voidInvoice(number, r)), done: 'Invoice voided.' })}
                >
                  Void
                </Button>
                {i.email && config?.email_enabled && (
                  <Button variant="secondary" onClick={() => confirm({ title: 'Email a payment reminder?', body: `It goes to ${i.email}.${i.last_reminder_at ? ` The last one was sent ${formatDateTime(i.last_reminder_at)}.` : ''}`, confirm: 'Send reminder', run: async () => saved(await api.remindInvoice(number)), done: 'Reminder queued.' })}>
                    Send reminder
                  </Button>
                )}
                <Button onClick={() => setDialog('pay')}>Record payment</Button>
              </>
            )}
            {i.status === 'paid' && refundable > 0 && <Button variant="secondary" onClick={() => setDialog('refund')}>Refund</Button>}
            {i.status === 'paid' && i.security_deposit > 0 && !i.bond_settled_at && <Button onClick={() => setDialog('bond')}>Settle bond</Button>}
          </>
        )
      }
    >
      <Loaded state={state} rows={8}>
        {(x) => (
          <>
            {unpaid && x.ai_risk_level && x.ai_risk_level !== 'low' && x.ai_risk_reason && <Alert tone="warning" className="mb-4">{x.ai_risk_reason} {x.ai_recommended_action}</Alert>}
            <InvoiceDocument invoice={x} />
          </>
        )}
      </Loaded>
      {dialog === 'pay' && i && <PaymentDialog title="Record payment" amount={i.amount_payable || 0} bond={i.security_deposit} onClose={() => setDialog(null)} save={async (p) => saved(await api.payInvoice(number, p))} />}
      {dialog === 'refund' && i && <RefundDialog invoice={i} refundable={refundable} onClose={() => setDialog(null)} onDone={saved} />}
      {dialog === 'bond' && i && <BondDialog invoice={i} onClose={() => setDialog(null)} onDone={saved} />}
    </Dialog>
  );
};

const RefundDialog: React.FC<{ invoice: Invoice; refundable: number; onClose: () => void; onDone: (i: Invoice) => void }> = ({ invoice, refundable, onClose, onDone }) => {
  const { toast } = useFeedback();
  const [amount, setAmount] = useState(String(refundable));
  const [reason, setReason] = useState('');
  const [reference, setReference] = useState('');
  const [cancel, setCancel] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  return (
    <Dialog title="Record a refund" size="sm" onClose={onClose} footer={<><Button variant="secondary" onClick={onClose}>Go back</Button><Button type="submit" form={id} busy={busy}>Record refund</Button></>}>
      <form
        id={id}
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            const r = await api.refundInvoice(invoice.invoice_number, { amount: Number(amount), reason: reason.trim(), reference: reference || undefined, cancel_booking: cancel });
            onDone(r.invoice);
            toast(`Refund recorded. Adjustment note ${r.adjustment_note.note_number} issued.`);
            onClose();
          } catch (err) {
            setError(errorText(err));
            setBusy(false);
          }
        }}
      >
        <Alert>This records the refund and issues an adjustment note. It does not move money, so make the bank transfer yourself.</Alert>
        <TextField label="Amount (inc GST)" type="number" inputMode="decimal" step="0.01" min="0.01" max={refundable} required value={amount} onChange={setAmount} hint={`Up to ${formatMoney(refundable)}. The bond is settled separately.`} />
        <TextField label="Reason" required minLength={3} maxLength={500} value={reason} onChange={setReason} hint="Shown to the customer on the adjustment note." />
        <TextField label="Bank transfer reference" optional maxLength={120} value={reference} onChange={setReference} />
        {invoice.booking_reference && <Checkbox checked={cancel} onChange={setCancel}>Also cancel the booking and free its time, if it is still active</Checkbox>}
        {error && <Alert tone="error">{error}</Alert>}
      </form>
    </Dialog>
  );
};

const BondDialog: React.FC<{ invoice: Invoice; onClose: () => void; onDone: (i: Invoice) => void }> = ({ invoice, onClose, onDone }) => {
  const { toast } = useFeedback();
  const bond = invoice.security_deposit;
  const [keep, setKeep] = useState('0');
  const [reason, setReason] = useState('');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const kept = Math.min(bond, Math.max(0, Number(keep) || 0));
  const id = useId();
  return (
    <Dialog title="Settle the bond" size="sm" onClose={onClose} footer={<><Button variant="secondary" onClick={onClose}>Go back</Button><Button type="submit" form={id} busy={busy}>Settle bond</Button></>}>
      <form
        id={id}
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            onDone(await api.settleBond(invoice.invoice_number, { refund_amount: round(bond - kept), forfeit_amount: kept, reason: reason || undefined, reference: reference || undefined }));
            toast('Bond settled.');
            onClose();
          } catch (err) {
            setError(errorText(err));
            setBusy(false);
          }
        }}
      >
        <Alert>This records the outcome. Transfer the returned amount from your bank yourself.</Alert>
        <TextField label="Amount to keep" type="number" inputMode="decimal" step="0.01" min="0" max={bond} required value={keep} onChange={setKeep} hint={`Bond held: ${formatMoney(bond)}. Keep 0 to return all of it.`} />
        {kept > 0 && <TextField label="Reason for keeping it" required maxLength={500} value={reason} onChange={setReason} hint="Shown to the customer." />}
        <TextField label="Bank transfer reference" optional maxLength={120} value={reference} onChange={setReference} />
        <dl className="rounded-lg bg-brand-mint p-3 text-sm">
          <div className="flex justify-between"><dt>Return to customer</dt><dd className="font-semibold">{formatMoney(bond - kept)}</dd></div>
          <div className="flex justify-between"><dt>Keep{kept > 0 && ` (GST ${formatMoney(round(kept / 11))})`}</dt><dd className="font-semibold">{formatMoney(kept)}</dd></div>
        </dl>
        {error && <Alert tone="error">{error}</Alert>}
      </form>
    </Dialog>
  );
};

const RESULTS: Record<string, string> = { match: 'Ready to record', recorded: 'Recorded as paid', already_paid: 'Already paid', amount_mismatch: 'Amount differs', unknown_reference: 'Reference not found', unmatched: 'No reference found', needs_review: 'Check by hand' };

const BankImport: React.FC<{ onClose: () => void; onApplied: () => void }> = ({ onClose, onApplied }) => {
  const { toast } = useFeedback();
  const [csv, setCsv] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [result, setResult] = useState<BankReconcileResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (text: string, apply: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.reconcileBank(text, apply);
      setResult(r);
      if (apply) {
        toast(`${r.summary.recorded} payment${r.summary.recorded === 1 ? '' : 's'} recorded.`);
        onApplied();
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const ready = result && !result.applied ? result.summary.matched : 0;
  return (
    <Dialog title="Import bank statement" size="lg" onClose={onClose} footer={<><Button variant="secondary" onClick={onClose}>Close</Button>{ready > 0 && <Button busy={busy} onClick={() => csv && run(csv, true)}>Record {ready} payment{ready === 1 ? '' : 's'}</Button>}</>}>
      <div className="space-y-4">
        <p className="text-sm text-brand-muted">Export recent transactions from internet banking as CSV. Payments that quote a booking reference and match the amount owed exactly are found for you. Nothing is recorded until you confirm.</p>
        <label className={buttonClass('secondary', 'md', 'cursor-pointer focus-within:ring-2 focus-within:ring-brand-forest')}>
          <Upload className="h-4 w-4" aria-hidden /> {name || 'Choose CSV file'}
          <input
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              if (f.size > 2_000_000) return setError('That file is over 2 MB. Export a shorter date range.');
              const text = await f.text();
              setName(f.name);
              setCsv(text);
              setResult(null);
              void run(text, false);
            }}
          />
        </label>
        {busy && !result && <p role="status" className="text-sm text-brand-muted">Reading the file…</p>}
        {error && <Alert tone="error">{error}</Alert>}
        {result && (
          <>
            <p className="text-sm font-medium">{result.summary.credits} incoming payment{result.summary.credits === 1 ? '' : 's'}: {result.applied ? `${result.summary.recorded} recorded` : `${result.summary.matched} ready`}, {result.summary.already_paid} already paid, {result.summary.amount_mismatch} with a different amount, {result.summary.unmatched} not matched</p>
            {result.results.length > 0 && (
              <div className="rounded-lg border border-line">
                <DataTable
                  caption="Incoming payments"
                  rows={result.results}
                  rowKey={(r) => String(r.line)}
                  columns={[
                    { header: 'Description', cell: (r) => <><span className="break-words">{r.description}</span>{r.reference && <span className="block text-xs text-brand-muted">{r.reference}</span>}</> },
                    { header: 'Date', cell: (r) => r.date || '—' },
                    { header: 'Received', right: true, cell: (r) => formatMoney(r.amount) },
                    { header: 'Owed', right: true, cell: (r) => (r.expected !== null ? formatMoney(r.expected) : '—') },
                    { header: 'Result', cell: (r) => <Badge tone={r.status === 'match' || r.status === 'recorded' ? 'green' : r.status === 'already_paid' ? 'neutral' : 'amber'}>{RESULTS[r.status] || 'Check by hand'}</Badge> },
                  ]}
                />
              </div>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
};

type Line = { description: string; quantity: string; unit_price: string; taxable: boolean };
const CustomInvoice: React.FC<{ onClose: () => void; onCreated: (i: Invoice) => void }> = ({ onClose, onCreated }) => {
  const { toast } = useFeedback();
  const [f, setF] = useState({ customer_name: '', business_name: '', abn: '', email: '', phone: '', due_date: '', notes: '' });
  const blank: Line = { description: '', quantity: '1', unit_price: '', taxable: true };
  const [lines, setLines] = useState<Line[]>([blank]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const setLine = (n: number, patch: Partial<Line>) => setLines(lines.map((l, i) => (i === n ? { ...l, ...patch } : l)));
  const ex = lines.reduce((s, l) => s + round((Number(l.quantity) || 0) * (Number(l.unit_price) || 0)), 0);
  const gst = lines.reduce((s, l) => s + (l.taxable ? round(round((Number(l.quantity) || 0) * (Number(l.unit_price) || 0)) * 0.1) : 0), 0);
  return (
    <Dialog title="Other invoice" size="lg" onClose={onClose} dirty={Boolean(f.customer_name || lines[0].description)} footer={<><Button variant="secondary" onClick={onClose}>Go back</Button><Button type="submit" form={id} busy={busy}>Issue invoice</Button></>}>
      <form
        id={id}
        className="space-y-5"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            const inv = await api.createCustomInvoice({
              ...(Object.fromEntries(Object.entries(f).filter(([, v]) => v.trim())) as { customer_name: string }),
              line_items: lines.map((l) => ({ description: l.description, quantity: Number(l.quantity), unit_price: Number(l.unit_price), taxable: l.taxable })),
            });
            toast(`${inv.invoice_number} issued.`);
            onCreated(inv);
          } catch (err) {
            setError(errorText(err));
            setBusy(false);
          }
        }}
      >
        <p className="text-sm text-brand-muted">For charges that are not a kitchen or storage booking. Bookings get their invoice when you approve them.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Customer name" required value={f.customer_name} onChange={set('customer_name')} maxLength={160} />
          <TextField label="Business" optional value={f.business_name} onChange={set('business_name')} maxLength={160} />
          <TextField label="Email" type="email" optional value={f.email} onChange={set('email')} />
          <TextField label="ABN" optional inputMode="numeric" value={f.abn} onChange={set('abn')} />
          <TextField label="Due date" type="date" optional value={f.due_date} onChange={set('due_date')} />
        </div>
        <fieldset className="space-y-3">
          <legend className="mb-2 font-semibold">Charges</legend>
          {lines.map((l, n) => (
            <div key={n} className="grid grid-cols-2 gap-3 rounded-lg border border-line p-3 sm:grid-cols-[1fr_5rem_8rem_auto] sm:items-end">
              <TextField label="Description" required maxLength={300} value={l.description} onChange={(v) => setLine(n, { description: v })} wrapClass="col-span-2 sm:col-span-1" />
              <TextField label="Quantity" type="number" min="0.01" step="0.01" required value={l.quantity} onChange={(v) => setLine(n, { quantity: v })} />
              <TextField label="Price ex GST" type="number" min="0" step="0.01" required value={l.unit_price} onChange={(v) => setLine(n, { unit_price: v })} />
              <div className="col-span-2 flex items-center justify-between gap-2 sm:col-span-1 sm:h-11">
                <Checkbox checked={l.taxable} onChange={(v) => setLine(n, { taxable: v })}>GST</Checkbox>
                {lines.length > 1 && <Button variant="ghost" size="sm" aria-label={`Remove charge ${n + 1}`} onClick={() => setLines(lines.filter((_, i) => i !== n))}><Trash2 className="h-4 w-4" aria-hidden /></Button>}
              </div>
            </div>
          ))}
          <Button size="sm" variant="secondary" onClick={() => setLines([...lines, blank])}><Plus className="h-4 w-4" aria-hidden /> Add charge</Button>
        </fieldset>
        <TextArea label="Notes on the invoice" optional rows={2} value={f.notes} onChange={set('notes')} maxLength={2000} />
        <p className="text-right text-sm">{formatMoney(ex)} + {formatMoney(gst)} GST = <strong className="text-base">{formatMoney(ex + gst)}</strong></p>
        {error && <Alert tone="error">{error}</Alert>}
      </form>
    </Dialog>
  );
};

const Assistant: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState<Awaited<ReturnType<typeof api.askFinanceAssistant>> | null>(null);
  return (
    <Dialog title="Ask about invoices" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            setAnswer(await api.askFinanceAssistant(query));
          } catch (err) {
            setError(errorText(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <TextArea label="Your question" required maxLength={1000} rows={2} value={query} onChange={setQuery} placeholder="Which invoices are overdue?" />
        <Button type="submit" busy={busy}>Ask</Button>
        {error && <Alert tone="error">{error}</Alert>}
        {answer && (
          <div className="rounded-lg border border-line p-4 text-sm" aria-live="polite">
            <p className="whitespace-pre-wrap">{answer.answer.replace(/\*\*/g, '')}</p>
            <p className="mt-3 text-xs text-brand-muted">{answer.isLiveGemini ? 'Written by an AI model from your invoice totals. Check figures against the list before acting on them.' : 'A standard summary from your invoice data. The AI assistant is not switched on.'}</p>
          </div>
        )}
      </form>
    </Dialog>
  );
};
