import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { api, formatDisplayDate, formatMoney } from '../services/api';
import type { Booking } from '../types';
import { bookingStatus, hoursLabel, shiftTimes } from '../lib/booking';
import { go, useRoute } from '../lib/route';
import { useDebounced, useLoad } from '../lib/useLoad';
import { Badge, Button, Card, DataTable, Empty, Loaded, PageHeader, Pager, SearchBox, Tabs } from '../ui';
import { useStaff } from './context';
import { BookingPanel } from './BookingPanel';
import { NewBooking } from './NewBooking';

const FILTERS = [
  { value: 'active', label: 'Upcoming' },
  { value: 'pending', label: 'To approve' },
  { value: 'approved', label: 'Awaiting payment' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'completed', label: 'Completed' },
  { value: 'refund_due', label: 'Refund due' },
  { value: 'all', label: 'All' },
];

export const Bookings: React.FC = () => {
  const { version } = useStaff();
  const { params } = useRoute();
  const open = params.get('ref');
  const adding = params.get('new') !== null;
  const status = params.get('status') || (open ? 'all' : 'active');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const term = useDebounced(search.trim());
  const soonestFirst = ['active', 'pending', 'approved', 'confirmed'].includes(status);
  const state = useLoad(() => api.staffBookings({ page, status, search: term, sort: soonestFirst ? 'oldest' : 'newest' }), [page, status, term, version]);
  const at = (next: Record<string, string>) => `admin/bookings?${new URLSearchParams({ status, ...next })}`;

  return (
    <>
      <PageHeader title="Bookings" text="Kitchen hire requests and shifts." actions={<Button onClick={() => go(at({ new: '' }))}><Plus className="h-4 w-4" aria-hidden /> New booking</Button>} />
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs label="Show" value={status} onChange={(v) => { setPage(1); go(`admin/bookings?status=${v}`); }} items={FILTERS} />
        <SearchBox label="Search bookings" placeholder="Name, reference, email" value={search} onChange={(v) => { setSearch(v); setPage(1); }} />
      </div>
      <Card flush>
        <Loaded state={state} rows={6}>
          {(d) =>
            d.items.length ? (
              <>
                <DataTable<Booking>
                  caption="Bookings"
                  rows={d.items}
                  rowKey={(b) => b.reference_code}
                  onOpen={(b) => go(at({ ref: b.reference_code }))}
                  columns={[
                    { header: 'Customer', cell: (b) => b.business_name || b.full_name },
                    { header: 'Date', cell: (b) => <span className="whitespace-nowrap">{formatDisplayDate(b.booking_date)}</span> },
                    { header: 'Time', cell: (b) => <>{shiftTimes(b)} <span className="text-brand-muted">({hoursLabel(b.duration_hours)})</span></> },
                    { header: 'Status', cell: (b) => { const s = bookingStatus(b); return <Badge tone={s.tone}>{s.label}</Badge>; } },
                    { header: 'Total', right: true, cell: (b) => formatMoney(b.total_price) },
                    { header: 'Reference', cell: (b) => <span className="whitespace-nowrap text-brand-muted">{b.reference_code}</span> },
                  ]}
                />
                <Pager page={d.page} pages={d.pages} total={d.total} noun="booking" onPage={setPage} />
              </>
            ) : (
              <Empty title={term ? 'No bookings match that search' : 'Nothing here'}>{term ? 'Try a different name or reference, or choose All.' : status === 'pending' ? 'Every request has been answered.' : 'Bookings will appear here.'}</Empty>
            )
          }
        </Loaded>
      </Card>
      {open && <BookingPanel key={open} reference={open} onClose={() => go(`admin/bookings?status=${params.get('status') || 'active'}`)} />}
      {adding && <NewBooking date={params.get('date') || undefined} onClose={() => go(`admin/bookings?status=${status}`)} onCreated={(b) => go(`admin/bookings?status=active&ref=${b.reference_code}`)} />}
    </>
  );
};
