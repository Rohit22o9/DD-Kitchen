import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { addDaysToDate, api, formatMoney, perthToday } from '../services/api';
import type { Report } from '../types';
import { INVOICE_KINDS } from '../lib/booking';
import { useLoad } from '../lib/useLoad';
import { Button, Card, cn, DataTable, Empty, errorText, Loaded, PageHeader, Tabs, TextField, useFeedback } from '../ui';

const monthStart = (d: string, back = 0) => new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1 - back, 1)).toISOString().slice(0, 10);
/** Australian financial year: 1 July to 30 June. */
const fyStart = (d: string) => `${Number(d.slice(5, 7)) >= 7 ? d.slice(0, 4) : Number(d.slice(0, 4)) - 1}-07-01`;

const presets = (today: string): Record<string, { label: string; from: string; to: string }> => ({
  month: { label: 'This month', from: monthStart(today), to: today },
  last: { label: 'Last month', from: monthStart(today, 1), to: addDaysToDate(monthStart(today), -1) },
  d90: { label: 'Last 90 days', from: addDaysToDate(today, -89), to: today },
  fy: { label: 'Financial year', from: fyStart(today), to: today },
});

export const Reports: React.FC = () => {
  const { toast } = useFeedback();
  const options = presets(perthToday());
  const [preset, setPreset] = useState('month');
  const [range, setRange] = useState({ from: options.month.from, to: options.month.to });
  const [exporting, setExporting] = useState(false);
  const state = useLoad(() => api.staffReport(range.from, range.to), [range.from, range.to]);
  const choose = (p: string) => {
    setPreset(p);
    if (options[p]) setRange({ from: options[p].from, to: options[p].to });
  };
  return (
    <>
      <PageHeader
        title="Reports"
        text="Worked out from recorded bookings and payments."
        actions={
          <Button
            variant="secondary"
            busy={exporting}
            onClick={async () => {
              setExporting(true);
              try {
                await api.staffExportBookings(range.from, range.to);
              } catch (err) {
                toast(errorText(err), 'error');
              } finally {
                setExporting(false);
              }
            }}
          >
            <Download className="h-4 w-4" aria-hidden /> Export bookings
          </Button>
        }
      />
      <div className="mb-5 space-y-3">
        <Tabs label="Period" value={preset} onChange={choose} items={[...Object.entries(options).map(([value, o]) => ({ value, label: o.label })), { value: 'custom', label: 'Choose dates' }]} />
        {preset === 'custom' && (
          <div className="grid max-w-md grid-cols-2 gap-3">
            <TextField label="From" type="date" required value={range.from} max={range.to} onChange={(from) => from && setRange({ ...range, from })} />
            <TextField label="To" type="date" required value={range.to} min={range.from} onChange={(to) => to && setRange({ ...range, to })} />
          </div>
        )}
      </div>
      <Loaded state={state} rows={6}>{(r) => <Body r={r} />}</Loaded>
    </>
  );
};

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const Body: React.FC<{ r: Report }> = ({ r }) => {
  const busiest = Math.max(...r.weekdays.map((w) => w.hours), 1);
  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line lg:grid-cols-4">
        {[
          ['Income received', formatMoney(r.income.net), `includes ${formatMoney(r.income.net_gst)} GST${r.income.refunded ? `, after ${formatMoney(r.income.refunded)} refunds` : ''}`],
          ['Paid shifts', String(r.bookings.used), `${r.bookings.total} requested in total`],
          ['Hours used', String(r.bookings.hours), `${r.bookings.average_hours} hours on average`],
          ['Kitchen in use', `${r.bookings.utilisation_percent}%`, `of ${r.bookings.open_hours.toLocaleString('en-AU')} open hours`],
        ].map(([k, v, note]) => (
          <div key={k} className="bg-white p-4"><dt className="text-sm text-brand-muted">{k}</dt><dd className="mt-1 text-xl font-bold">{v}</dd><dd className="text-xs text-brand-muted">{note}</dd></div>
        ))}
      </dl>
      <Card title={`Income received per ${r.interval}`}>
        {r.income.net > 0 ? <Columns series={r.series} interval={r.interval} /> : <Empty title="No payments in this period">Payments count on the day they were recorded.</Empty>}
      </Card>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Hours used by weekday">
          <ul className="space-y-2.5">
            {r.weekdays.map((w) => (
              <li key={w.weekday} className="grid grid-cols-[6rem_1fr_3rem] items-center gap-3 text-sm">
                <span>{DAYS[w.weekday - 1]}</span>
                <span className="h-4" aria-hidden><span className="block h-4 rounded-r bg-[#3F7D4A]" style={{ width: `${(w.hours / busiest) * 100}%` }} /></span>
                <span className="text-right tabular-nums">{w.hours} h</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Where income came from" flush>
          {r.income.by_kind.length ? (
            <DataTable caption="Income by type" rows={r.income.by_kind} rowKey={(k) => k.kind} columns={[{ header: 'Type', cell: (k) => INVOICE_KINDS[k.kind] || 'Other' }, { header: 'Invoices', right: true, cell: (k) => k.invoices }, { header: 'Income', right: true, cell: (k) => formatMoney(k.net) }]} />
          ) : <Empty title="No payments in this period" />}
        </Card>
      </div>
      <Card title="Top customers" flush>
        {r.top_customers.length ? (
          <DataTable caption="Top customers by hire value" rows={r.top_customers} rowKey={(c) => c.name} columns={[{ header: 'Customer', cell: (c) => c.name }, { header: 'Shifts', right: true, cell: (c) => c.bookings }, { header: 'Hours', right: true, cell: (c) => c.hours }, { header: 'Hire value inc GST', right: true, cell: (c) => formatMoney(c.total) }]} />
        ) : <Empty title="No paid shifts in this period" />}
      </Card>
    </div>
  );
};

const niceMax = (v: number) => {
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 4, 5, 10].map((m) => m * p).find((m) => m >= v) ?? v;
};
const label = (period: string, interval: string, long = false) =>
  new Date(`${period.length === 7 ? `${period}-01` : period}T00:00:00Z`).toLocaleDateString('en-AU', { timeZone: 'UTC', ...(interval === 'month' ? { month: long ? 'long' : 'short', year: long ? 'numeric' : undefined } : { day: 'numeric', month: long ? 'long' : 'short', year: long ? 'numeric' : undefined }) });

/** One series, so one colour and no legend; the values are in the tooltip and the table below. */
const Columns: React.FC<{ series: Report['series']; interval: string }> = ({ series, interval }) => {
  const [active, setActive] = useState<number | null>(null);
  const max = niceMax(Math.max(...series.map((s) => s.income), 1));
  const step = Math.ceil(series.length / 6);
  const a = active !== null ? series[active] : null;
  return (
    <div>
      <div className="flex gap-3">
        <div className="flex h-52 flex-col justify-between text-right text-xs tabular-nums text-brand-muted" aria-hidden>
          {[max, max / 2, 0].map((t) => <span key={t} className="-my-2">${t.toLocaleString('en-AU')}</span>)}
        </div>
        <div className="relative min-w-0 flex-1">
          <div className="pointer-events-none absolute inset-0 flex h-52 flex-col justify-between" aria-hidden>{[0, 1, 2].map((n) => <span key={n} className="border-t border-line" />)}</div>
          <ul className="relative flex h-52 items-end gap-0.5" onMouseLeave={() => setActive(null)} aria-label={`Income received per ${interval}`}>
            {series.map((s, i) => (
              <li key={s.period} className="flex h-full min-w-0 flex-1 items-end justify-center" onMouseEnter={() => setActive(i)}>
                <span className="sr-only">{label(s.period, interval, true)}: {formatMoney(s.income)}</span>
                <span aria-hidden className={cn('w-full max-w-6 rounded-t', active === i ? 'bg-brand-forest' : 'bg-[#3F7D4A]')} style={{ height: `${(s.income / max) * 100}%` }} />
              </li>
            ))}
          </ul>
          {a && (
            <div role="presentation" className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg bg-brand-dark px-3 py-2 text-xs text-white shadow-pop" style={{ left: `clamp(5rem, ${((active! + 0.5) / series.length) * 100}%, calc(100% - 5rem))` }}>
              <span className="block font-semibold">{formatMoney(a.income)}</span>{label(a.period, interval, true)}<span className="block">{a.hours} hours, {a.bookings} shift{a.bookings === 1 ? '' : 's'}</span>
            </div>
          )}
          <div className="mt-2 flex text-xs text-brand-muted" aria-hidden>
            {series.map((s, i) => <span key={s.period} className="flex min-w-0 flex-1 justify-center whitespace-nowrap">{i % step === 0 && <span>{label(s.period, interval)}</span>}</span>)}
          </div>
        </div>
      </div>
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer font-medium text-brand-forest">Show as a table</summary>
        <div className="mt-2 max-h-72 overflow-y-auto rounded-lg border border-line">
          <DataTable caption={`Income, hours and shifts per ${interval}`} rows={series} rowKey={(s) => s.period} columns={[{ header: interval === 'month' ? 'Month' : 'Date', cell: (s) => label(s.period, interval, true) }, { header: 'Income', right: true, cell: (s) => formatMoney(s.income) }, { header: 'Hours', right: true, cell: (s) => s.hours }, { header: 'Shifts', right: true, cell: (s) => s.bookings }]} />
        </div>
      </details>
    </div>
  );
};
