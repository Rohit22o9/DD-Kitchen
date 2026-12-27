import React, { useState } from 'react';
import { LogOut, Menu, X } from 'lucide-react';
import { api } from '../services/api';
import { go, useRoute } from '../lib/route';
import { useLoad } from '../lib/useLoad';
import { Alert, Button, buttonClass, Card, cn, Empty, errorText, Loading, PageHeader, SelectField, TextArea } from '../ui';
import { useSession } from '../session';
import { GUIDELINES } from '../site/content';
import logo from '../assets/images/logo.webp';
import { CustomerContext, type CustomerData } from './data';
import { Overview } from './Overview';
import { Bookings } from './Bookings';
import { Invoices } from './Invoices';
import { Account } from './Account';

const PAGES: { path: string; label: string; page: React.ComponentType }[] = [
  { path: '', label: 'Overview', page: Overview },
  { path: 'bookings', label: 'Bookings', page: Bookings },
  { path: 'invoices', label: 'Invoices', page: Invoices },
  { path: 'guidelines', label: 'Kitchen guide', page: () => <Guidelines /> },
  { path: 'help', label: 'Help', page: () => <Help /> },
  { path: 'account', label: 'Account', page: Account },
];

export const CustomerApp: React.FC = () => {
  const { user, setUser, openAuth } = useSession();
  const { segments } = useRoute();
  const [open, setOpen] = useState(false);
  const path = segments[1] || '';
  const current = PAGES.find((p) => p.path === path);
  // One load for the whole area, so pages and counts always agree.
  const state = useLoad<CustomerData>(async () => {
    if (!api.getUserToken()) return { bookings: [], storage: [], invoices: [] };
    const [bookings, storage, invoices] = await Promise.all([api.getUserBookings(), api.getUserStorageBookings(), api.getUserInvoices()]);
    return { bookings, storage, invoices };
  }, [user?.id]);

  if (!user)
    return (
      <main className="flex min-h-screen items-center justify-center p-4">
        <Card className="w-full max-w-sm text-center">
          <img src={logo} alt="Daily Drop" width={168} height={32} className="mx-auto h-8 w-auto" />
          <h1 className="mt-5 text-xl font-bold">Sign in to see your bookings</h1>
          <div className="mt-5 space-y-2"><Button className="w-full" onClick={() => openAuth('login')}>Sign in</Button><Button className="w-full" variant="secondary" onClick={() => openAuth('signup')}>Create an account</Button></div>
          <p className="mt-4 text-sm"><a href="#" className="underline">Back to the website</a></p>
        </Card>
      </main>
    );

  const Current = current?.page;
  const signOut = async () => {
    const done = api.logout('user');
    setUser(null);
    go('');
    await done;
  };
  const link = (p: (typeof PAGES)[number], block = false) => (
    <a key={p.path} href={`#customer${p.path && `/${p.path}`}`} onClick={() => setOpen(false)} aria-current={p.path === path ? 'page' : undefined} className={cn('rounded-lg px-3 text-sm font-medium', block ? 'block py-3' : 'py-2', p.path === path ? 'bg-brand-mint text-brand-forest' : 'text-brand-muted hover:text-brand-dark')}>
      {p.label}
    </a>
  );
  return (
    <CustomerContext.Provider value={state}>
      <header className="sticky top-0 z-30 border-b border-line bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <a href="#" aria-label="Daily Drop website"><img src={logo} alt="Daily Drop" width={168} height={32} className="h-7 w-auto" /></a>
          <nav aria-label="Your account" className="hidden gap-1 lg:flex">{PAGES.map((p) => link(p))}</nav>
          <div className="flex items-center gap-1">
            <Button variant="ghost" className="hidden lg:inline-flex" onClick={signOut}><LogOut className="h-4 w-4" aria-hidden /> Sign out</Button>
            <Button variant="ghost" className="px-2.5 lg:hidden" aria-expanded={open} aria-controls="account-menu" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>{open ? <X className="h-5 w-5" aria-hidden /> : <Menu className="h-5 w-5" aria-hidden />}</Button>
          </div>
        </div>
        {open && <nav id="account-menu" aria-label="Menu" className="border-t border-line p-2 lg:hidden">{PAGES.map((p) => link(p, true))}<Button variant="ghost" className="mt-1 w-full justify-start px-3" onClick={signOut}><LogOut className="h-4 w-4" aria-hidden /> Sign out</Button></nav>}
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">{Current ? <Current /> : <Empty title="That page does not exist" action={<a className={buttonClass('secondary')} href="#customer">Go to your overview</a>} />}</main>
    </CustomerContext.Provider>
  );
};

const Guidelines: React.FC = () => (
  <>
    <PageHeader title="Kitchen guide" text="Please share this with everyone working your shift." />
    <div className="grid gap-5 md:grid-cols-2">
      {GUIDELINES.map((g) => <Card key={g.title} title={g.title}><ul className="list-disc space-y-2 pl-5 text-sm">{g.items.map((i) => <li key={i}>{i}</li>)}</ul></Card>)}
    </div>
    <p className="mt-5 text-sm text-brand-muted">The full rules are in the <a href="#terms" className="underline">Terms and Conditions</a>.</p>
  </>
);

const TOPICS = ['Broken or faulty equipment', 'Door code or access', 'Change or cancel a booking', 'Invoice or payment', 'Cleaning or supplies', 'Something else'];
const Help: React.FC = () => {
  const { user, config } = useSession();
  const { params } = useRoute();
  const reference = params.get('ref');
  const [topic, setTopic] = useState(reference ? TOPICS[2] : TOPICS[0]);
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!user) return <Loading />;
  return (
    <>
      <PageHeader title="Help" text={config ? <>Urgent, or already at the kitchen? Call <a className="font-semibold underline" href={`tel:${config.kitchen_phone.replace(/\s/g, '')}`}>{config.kitchen_phone}</a>.</> : undefined} />
      <Card title="Send us a message" className="max-w-2xl">
        {sent ? (
          <Alert tone="success" title="Message sent">Your reference is {sent}. We will reply to {user.email}{user.phone ? ` or call ${user.phone}` : ''}. <button type="button" className="font-semibold underline" onClick={() => { setSent(null); setMessage(''); }}>Send another</button></Alert>
        ) : (
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError(null);
              try {
                const r = await api.submitEnquiry({ full_name: user.full_name, email: user.email, phone: user.phone, business_name: user.business_name, business_type: `Customer help: ${topic}`, message: reference ? `[${reference}] ${message}` : message });
                setSent(r.reference_code || 'on file');
              } catch (err) {
                setError(errorText(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            {reference && <p className="text-sm">About booking <strong>{reference}</strong></p>}
            <SelectField label="What is it about?" value={topic} onChange={setTopic} options={TOPICS.map((t) => ({ value: t, label: t }))} />
            <TextArea label="Message" required rows={5} maxLength={4900} value={message} onChange={setMessage} />
            {error && <Alert tone="error">{error}</Alert>}
            <Button type="submit" busy={busy}>Send message</Button>
          </form>
        )}
      </Card>
    </>
  );
};
