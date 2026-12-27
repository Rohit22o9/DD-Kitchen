import React from 'react';
import { ChevronRight } from 'lucide-react';
import { formatMoney } from '../services/api';
import { bookingStatus, leaseLabel, shiftLabel, STORAGE_LABELS } from '../lib/booking';
import { Alert, Badge, buttonClass, Card, Empty, Loaded, PageHeader } from '../ui';
import { useSession } from '../session';
import { VerifyEmail } from '../site/BookKitchen';
import { splitByDate, useCustomer } from './data';

export const Overview: React.FC = () => {
  const { user, config } = useSession();
  const state = useCustomer();
  const missing = [!user?.food_safety_cert_name && 'Food Safety Supervisor certificate', !user?.liability_insurance_name && 'public liability insurance'].filter(Boolean);
  return (
    <>
      <PageHeader title={`Hello, ${user?.full_name.split(' ')[0]}`} actions={<a href="#book" className={buttonClass('accent')}>Book the kitchen</a>} />
      <div className="space-y-5">
        {config?.email_verification_required && !user?.email_verified && <Alert tone="warning" title="Confirm your email to book"><VerifyEmail /></Alert>}
        <Loaded state={state}>
          {(d) => {
            const kitchen = splitByDate(d.bookings, (b) => `${b.booking_date} ${b.start_time}`).live;
            const storage = splitByDate(d.storage, (s) => s.start_date).live;
            const toPay = [
              ...kitchen.map((b) => ({ ref: b.reference_code, b, text: shiftLabel(b) })),
              ...storage.map((s) => ({ ref: s.reference_code, b: s, text: `${STORAGE_LABELS[s.storage_type]}, ${leaseLabel(s)}` })),
            ].filter((x) => x.b.status === 'approved' && x.b.payment_status === 'unpaid' && !x.b.payment_notified_at);
            const upcoming = [
              ...kitchen.map((b) => ({ ref: b.reference_code, at: b.booking_date, title: 'Kitchen', text: shiftLabel(b), s: bookingStatus(b), code: b.access_code })),
              ...storage.map((s) => ({ ref: s.reference_code, at: s.start_date, title: `${STORAGE_LABELS[s.storage_type]} storage`, text: leaseLabel(s), s: bookingStatus(s), code: s.access_code })),
            ].sort((a, b) => a.at.localeCompare(b.at));
            return (
              <div className="space-y-5">
                {(toPay.length > 0 || missing.length > 0) && (
                  <Card title="To do" flush>
                    <ul className="divide-y divide-line">
                      {toPay.map((x) => <li key={x.ref}><a href={`#customer/bookings?ref=${x.ref}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-brand-cream sm:px-5"><span><span className="font-semibold">Pay {formatMoney(x.b.amount_payable)}</span><span className="block text-sm text-brand-muted">{x.text}{x.b.security_deposit ? `, includes a ${formatMoney(x.b.security_deposit)} refundable bond` : ''}</span></span><ChevronRight className="h-5 w-5 shrink-0 text-brand-muted" aria-hidden /></a></li>)}
                      {missing.length > 0 && <li><a href="#customer/account" className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-brand-cream sm:px-5"><span><span className="font-semibold">Upload your documents</span><span className="block text-sm text-brand-muted">We still need your {missing.join(' and ')}.</span></span><ChevronRight className="h-5 w-5 shrink-0 text-brand-muted" aria-hidden /></a></li>}
                    </ul>
                  </Card>
                )}
                <Card title="Coming up" flush action={<a href="#customer/bookings" className="text-sm font-semibold text-brand-forest underline">All bookings</a>}>
                  {upcoming.length ? (
                    <ul className="divide-y divide-line">
                      {upcoming.slice(0, 5).map((x) => (
                        <li key={x.ref}><a href={`#customer/bookings?ref=${x.ref}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 hover:bg-brand-cream sm:px-5"><span><span className="font-semibold">{x.title}</span><span className="block text-sm text-brand-muted">{x.text}</span></span><span className="flex items-center gap-3">{x.code && <span className="text-sm">Door code <strong className="tabular-nums">{x.code}</strong></span>}<Badge tone={x.s.tone}>{x.s.label}</Badge></span></a></li>
                      ))}
                    </ul>
                  ) : <Empty title="Nothing booked yet" action={<a href="#book" className={buttonClass('secondary')}>Find a time</a>}>Your requests and confirmed shifts will be listed here.</Empty>}
                </Card>
              </div>
            );
          }}
        </Loaded>
      </div>
    </>
  );
};
