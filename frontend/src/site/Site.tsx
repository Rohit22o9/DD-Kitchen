import React, { useEffect, useState } from 'react';
import { Check, ChevronDown, Clock, Mail, MapPin, Menu, MessageCircle, Phone, X } from 'lucide-react';
import { addDaysToDate, api, formatPrice, perthToday } from '../services/api';
import { durations, hoursLabel, openingText } from '../lib/booking';
import { useRoute } from '../lib/route';
import { Alert, Button, buttonClass, Card, cn, errorText, SelectField, Tabs, TextArea, TextField } from '../ui';
import { SlotPicker, type Slot } from '../components/SlotPicker';
import { useSession } from '../session';
import { BookKitchen } from './BookKitchen';
import { BookStorage } from './BookStorage';
import { AUDIENCES, BENEFITS, ENQUIRY_TYPES, EQUIPMENT, EQUIPMENT_GROUPS, FACTS, faqs, NEEDS, ROOMS, STEPS, TOUR_IMAGE } from './content';
import logo from '../assets/images/logo.webp';
import logoWhite from '../assets/images/logo-white.webp';
import hero from '../assets/photos/kitchen-team.webp';
import heroSmall from '../assets/photos/kitchen-team-small.webp';

const LINKS = [['kitchen', 'The kitchen'], ['equipment', 'Equipment'], ['how-it-works', 'How it works'], ['pricing', 'Pricing'], ['faq', 'Questions'], ['contact', 'Contact']];

const Section: React.FC<{ id?: string; title: string; text?: React.ReactNode; tint?: boolean; children: React.ReactNode }> = ({ id, title, text, tint, children }) => (
  <section id={id} className={cn('py-14 sm:py-20', tint && 'border-y border-line bg-white')}>
    <div className="mx-auto max-w-6xl px-4 sm:px-6">
      <h2 className="text-3xl font-bold tracking-tight">{title}</h2>
      {text && <p className="mt-2 max-w-2xl text-brand-muted">{text}</p>}
      <div className="mt-8">{children}</div>
    </div>
  </section>
);

export const Header: React.FC = () => {
  const { user, openAuth } = useSession();
  const [open, setOpen] = useState(false);
  const account = user ? <a href="#customer" className={buttonClass('secondary')}>My account</a> : <Button variant="secondary" onClick={() => { setOpen(false); openAuth('login'); }}>Sign in</Button>;
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-white focus:p-3">Skip to content</a>
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <a href="#top" aria-label="Daily Drop home"><img src={logo} alt="Daily Drop" width={168} height={32} className="h-8 w-auto" /></a>
        <nav aria-label="Main" className="hidden items-center gap-5 text-sm font-medium lg:flex">{LINKS.map(([id, label]) => <a key={id} href={`#${id}`} className="py-2 hover:text-brand-orange-text">{label}</a>)}</nav>
        <div className="flex items-center gap-2">
          <span className="hidden sm:block">{account}</span>
          <a href="#book" className={buttonClass('accent')}>Book</a>
          <Button variant="ghost" className="px-2.5 lg:hidden" aria-expanded={open} aria-controls="site-menu" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>{open ? <X className="h-5 w-5" aria-hidden /> : <Menu className="h-5 w-5" aria-hidden />}</Button>
        </div>
      </div>
      {open && (
        <nav id="site-menu" aria-label="Menu" className="border-t border-line px-4 pb-4 pt-2 lg:hidden">
          {LINKS.map(([id, label]) => <a key={id} href={`#${id}`} onClick={() => setOpen(false)} className="block py-3 font-medium">{label}</a>)}
          <div className="pt-2 sm:hidden">{account}</div>
        </nav>
      )}
    </header>
  );
};

export const Footer: React.FC = () => {
  const { config } = useSession();
  const seller = config?.seller;
  return (
    <footer className="bg-brand-forest-dark py-12 text-sm text-gray-200">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <img src={logoWhite} alt="Daily Drop" width={168} height={32} className="h-8 w-auto" loading="lazy" />
            <p className="mt-4 font-semibold text-white">Your kitchen. Your hours. Your business.</p>
            <p className="mt-2 max-w-sm">Commercial kitchen hire by the hour in Victoria Park, Perth.</p>
          </div>
          <nav aria-label="Footer" className="space-y-1">{LINKS.map(([id, label]) => <a key={id} href={`#${id}`} className="block py-1 hover:text-white hover:underline">{label}</a>)}</nav>
          <address className="space-y-2 not-italic">
            {config && <><p>{config.kitchen_address}</p><p><a className="hover:underline" href={`tel:${config.kitchen_phone.replace(/\s/g, '')}`}>{config.kitchen_phone}</a></p><p><a className="hover:underline" href={`mailto:${config.kitchen_email}`}>{config.kitchen_email}</a></p></>}
          </address>
        </div>
        <div className="mt-10 flex flex-wrap justify-between gap-x-6 gap-y-3 border-t border-white/20 pt-6">
          <p>© {perthToday().slice(0, 4)} {seller?.legal_name || 'Daily Drop'}{seller?.abn && `, ABN ${seller.abn}`}</p>
          <p className="flex flex-wrap gap-x-5 gap-y-2"><a href="#terms" className="hover:underline">Terms and Conditions</a><a href="#privacy" className="hover:underline">Privacy</a><a href="#admin" className="hover:underline">Staff sign in</a></p>
        </div>
      </div>
    </footer>
  );
};

export const Site: React.FC = () => {
  const { config, configError, reloadConfig } = useSession();
  const { segments, params } = useRoute();
  const [slot, setSlot] = useState<Slot>({ date: addDaysToDate(perthToday(), 1), time: '09:00', hours: 4 });
  const [service, setService] = useState<'kitchen' | 'storage'>(params.get('type') === 'storage' ? 'storage' : 'kitchen');
  const target = segments[0];

  // Coming back from another screen, the section did not exist yet when the address changed.
  useEffect(() => {
    if (!target) return;
    const t = setTimeout(() => document.getElementById(target)?.scrollIntoView(), 50);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Open on a free day rather than greeting people with a clash.
  useEffect(() => {
    let active = true;
    const start = addDaysToDate(perthToday(), 1);
    const firstFree = async (from: string) => {
      const days = await api.getMonthAvailability(Number(from.slice(0, 4)), Number(from.slice(5, 7)));
      return Object.values(days).filter((d) => d.status === 'available' && d.date >= start).map((d) => d.date).sort()[0];
    };
    void (async () => {
      try {
        const nextMonth = addDaysToDate(`${start.slice(0, 7)}-28`, 4);
        const free = (await firstFree(start)) || (await firstFree(nextMonth));
        if (active && free) setSlot((s) => (s.date === start ? { ...s, date: free } : s));
      } catch {
        // The picker shows its own message if the calendar can't be reached.
      }
    })();
    return () => {
      active = false;
    };
  }, []);
  // Keep the chosen length valid if the kitchen's shortest booking is longer.
  useEffect(() => {
    const allowed = config && durations(config);
    if (allowed && !allowed.includes(slot.hours)) setSlot((s) => ({ ...s, hours: allowed[0] }));
  }, [config, slot.hours]);

  const book = (hours?: number) => {
    setService('kitchen');
    if (hours) setSlot({ ...slot, hours });
    document.getElementById('book')?.scrollIntoView();
  };

  return (
    <div id="top">
      <Header />
      <main id="main">
        {configError && <Alert tone="error" className="mx-auto mt-4 max-w-6xl" title="Bookings are not available right now">We can't reach our booking system. <button type="button" className="font-semibold underline" onClick={reloadConfig}>Try again</button></Alert>}
        <section className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-10 sm:px-6 lg:grid-cols-2 lg:py-16">
          <div>
            <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">A professional kitchen, whenever you need it.</h1>
            <p className="mt-4 text-lg text-brand-muted">Hire a fully equipped, council-compliant commercial kitchen by the hour in Victoria Park, Perth. For caterers, food businesses, meal prep and more.</p>
            <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium">
              {[config && `From ${hoursLabel(config.min_rental_hours)}`, config && openingText(config), 'All equipment included'].filter(Boolean).map((t) => <li key={String(t)} className="flex items-center gap-2"><Check className="h-4 w-4 text-green-700" aria-hidden />{t}</li>)}
            </ul>
            <Card className="mt-7" title="Check a time">
              <SlotPicker config={config} slot={slot} onChange={setSlot} onCheck={() => {}} />
              <Button variant="accent" size="lg" className="mt-4 w-full sm:w-auto" onClick={() => book()}>See dates and book</Button>
            </Card>
          </div>
          <img src={hero} srcSet={`${heroSmall} 760w, ${hero} 1448w`} sizes="(min-width: 1024px) 560px, 100vw" width={1448} height={1086} fetchPriority="high" alt="Chefs preparing food at the benches of the Daily Drop kitchen" className="w-full rounded-2xl object-cover" />
        </section>

        <Section id="kitchen" tint title="The kitchen" text="Whether you are testing a menu, scaling up production or covering a busy week, the space and equipment are ready to use.">
          <div className="grid gap-6 sm:grid-cols-2">
            {ROOMS.map((r) => (
              <figure key={r.title}>
                <img src={r.image} alt={r.alt} width={1000} height={750} loading="lazy" className="aspect-[4/3] w-full rounded-xl object-cover" />
                <figcaption className="mt-3"><span className="font-semibold">{r.title}</span><span className="block text-sm text-brand-muted">{r.text}</span></figcaption>
              </figure>
            ))}
          </div>
          <dl className="mt-10 grid grid-cols-2 gap-6 border-t border-line pt-8 lg:grid-cols-4">{FACTS.map(([k, v]) => <div key={k}><dt className="text-lg font-bold">{k}</dt><dd className="text-sm text-brand-muted">{v}</dd></div>)}</dl>
        </Section>

        <Equipment />

        <Section tint title="Who hires the kitchen" text="One kitchen, used in many different ways.">
          <ul className="grid gap-x-8 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
            {AUDIENCES.map((a) => <li key={a.title}><h3 className="font-semibold">{a.title}</h3><p className="mt-1 text-sm text-brand-muted">{a.text}</p><p className="mt-2 text-sm font-medium">{a.shift}</p></li>)}
          </ul>
        </Section>

        <Section id="how-it-works" title="How it works">
          <ol className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => <li key={s.title}><span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-forest text-sm font-bold text-white">{i + 1}</span><h3 className="mt-3 font-semibold">{s.title}</h3><p className="mt-1 text-sm text-brand-muted">{s.text}</p></li>)}
          </ol>
          <div className="mt-10 rounded-xl border border-line bg-white p-5">
            <h3 className="font-semibold">What you need before your first shift</h3>
            <ul className="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-sm">{NEEDS.map((n) => <li key={n} className="flex items-center gap-2"><Check className="h-4 w-4 shrink-0 text-green-700" aria-hidden />{n}</li>)}</ul>
            <p className="mt-3 text-sm text-brand-muted">Upload the certificate and insurance to your account. The details are in the <a href="#terms" className="underline">Terms and Conditions</a>.</p>
          </div>
        </Section>

        <Pricing onBook={book} />

        <section id="book" className="border-y border-line bg-brand-mint py-14 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-3xl font-bold tracking-tight">Book</h2>
            <div className="mb-6 mt-4"><Tabs label="What to book" value={service} onChange={setService} items={[{ value: 'kitchen', label: 'Kitchen' }, { value: 'storage', label: 'Storage' }]} /></div>
            {service === 'kitchen' ? <BookKitchen slot={slot} setSlot={setSlot} /> : <BookStorage />}
          </div>
        </section>

        <Section title="Why hire instead of build">
          <dl className="grid gap-8 sm:grid-cols-3">{BENEFITS.map(([t, d]) => <div key={t}><dt className="font-semibold">{t}</dt><dd className="mt-1 text-sm text-brand-muted">{d}</dd></div>)}</dl>
        </Section>

        <Tour />
        <Section id="faq" title="Questions and answers"><Faq /></Section>
        <Section id="contact" tint title="Contact us" text="Ask about regular shifts, storage or anything else. Tell us what you need and we will reply."><Contact /></Section>
      </main>
      <Footer />
    </div>
  );
};

const Equipment: React.FC = () => {
  const [group, setGroup] = useState<(typeof EQUIPMENT_GROUPS)[number]['value']>('all');
  const [all, setAll] = useState(false);
  const list = EQUIPMENT.filter((e) => group === 'all' || e.group === group);
  const shown = all || group !== 'all' ? list : list.slice(0, 8);
  return (
    <Section id="equipment" title="Equipment" text="Photographed in our kitchen, and included in every booking. Need something else? Mention it when you book.">
      <Tabs label="Type of equipment" value={group} onChange={setGroup} items={EQUIPMENT_GROUPS} />
      <ul className="mt-5 grid grid-cols-2 gap-x-4 gap-y-7 lg:grid-cols-4">
        {shown.map((e) => (
          <li key={e.name}>
            <img src={e.image} alt="" width={560} height={420} loading="lazy" className="aspect-[4/3] w-full rounded-lg object-cover" />
            <h3 className="mt-2 text-sm font-semibold">{e.name}</h3>
            <p className="mt-0.5 text-sm text-brand-muted">{e.text}</p>
          </li>
        ))}
      </ul>
      {shown.length < list.length && <div className="mt-8 text-center"><Button variant="secondary" onClick={() => setAll(true)}>Show all {list.length} items</Button></div>}
    </Section>
  );
};

const Pricing: React.FC<{ onBook: (hours?: number) => void }> = ({ onBook }) => {
  const { config } = useSession();
  const packages = [...(config?.packages || [])].sort((a, b) => a.hours - b.hours);
  const s = config?.storage_pricing;
  return (
    <Section id="pricing" tint title="Pricing" text="No lease and no lock-in. The booking form shows the full price, including GST, before you send a request.">
      {!config ? <p className="text-brand-muted">Loading prices…</p> : (
        <>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {packages.map((p) => (
              <li key={p.hours} className="flex flex-col rounded-xl border border-line p-5">
                <h3 className="font-semibold">{hoursLabel(p.hours)}</h3>
                {p.label && <p className="text-sm text-brand-muted">{p.label}</p>}
                <p className="mt-4"><span className="text-3xl font-bold">{formatPrice(p.price)}</span> <span className="text-sm text-brand-muted">+ GST</span></p>
                <p className="mb-5 text-sm text-brand-muted">{formatPrice(Math.round((p.price / p.hours) * 100) / 100)} an hour</p>
                <Button variant="secondary" className="mt-auto" onClick={() => onBook(p.hours)}>Book {hoursLabel(p.hours)}</Button>
              </li>
            ))}
          </ul>
          <dl className="mt-8 grid gap-x-10 gap-y-3 text-sm sm:grid-cols-2">
            {[
              ['Any other length', `${formatPrice(config.hourly_rental_rate)} an hour + GST, from ${hoursLabel(config.min_rental_hours)}`],
              ['Cleaning fee', config.cleaning_fee ? `${formatPrice(config.cleaning_fee)} + GST` : 'None, if you leave the kitchen clean'],
              ['Refundable kitchen bond', formatPrice(config.security_deposit)],
              ...(s ? [['Storage, inc GST', `${formatPrice(s.daily)} a day, ${formatPrice(s.weekly)} a week, ${formatPrice(s.monthly)} for 30 days, plus a ${formatPrice(s.security_deposit)} refundable bond`]] : []),
            ].map(([k, v]) => <div key={k} className="flex justify-between gap-6 border-b border-line pb-3"><dt className="text-brand-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}
          </dl>
          <p className="mt-6 text-sm">Need 20 or more hours every week? <a href="#contact" className="font-semibold text-brand-orange-text underline">Ask us about a regular arrangement</a>.</p>
        </>
      )}
    </Section>
  );
};

const whatsapp = (n: string, text: string) => `https://wa.me/${n.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;

const Tour: React.FC = () => {
  const { config } = useSession();
  return (
    <section className="border-t border-line bg-white py-14 sm:py-20">
      <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 sm:px-6 lg:grid-cols-2">
        <img src={TOUR_IMAGE.image} alt={TOUR_IMAGE.alt} width={1000} height={750} loading="lazy" className="aspect-[4/3] w-full rounded-2xl object-cover" />
        <div>
          <h2 className="text-3xl font-bold tracking-tight">See it before you book</h2>
          <p className="mt-2 text-brand-muted">Visit the kitchen, check the equipment and prep spaces, and ask us anything about hiring it.</p>
          <ul className="mt-5 space-y-2 text-sm">
            {config && <li className="flex gap-3"><MapPin className="h-5 w-5 shrink-0 text-brand-muted" aria-hidden />{config.kitchen_address}</li>}
            <li className="flex gap-3"><Clock className="h-5 w-5 shrink-0 text-brand-muted" aria-hidden />Tours by appointment</li>
          </ul>
          {config && (
            <div className="mt-6 flex flex-wrap gap-2">
              <a className={buttonClass()} href={`tel:${config.kitchen_phone.replace(/\s/g, '')}`}><Phone className="h-4 w-4" aria-hidden /> Call {config.kitchen_phone}</a>
              {config.kitchen_whatsapp && <a className={buttonClass('secondary')} target="_blank" rel="noopener noreferrer" href={whatsapp(config.kitchen_whatsapp, "Hello Daily Drop, I'd like to book a kitchen tour.")}><MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp</a>}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

const Faq: React.FC = () => {
  const { config } = useSession();
  return (
    <div className="max-w-3xl divide-y divide-line rounded-xl border border-line bg-white">
      {faqs(config).map((f) => (
        <details key={f.q} className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-4 font-medium [&::-webkit-details-marker]:hidden">{f.q}<ChevronDown className="h-5 w-5 shrink-0 text-brand-muted transition-transform group-open:rotate-180" aria-hidden /></summary>
          <p className="px-4 pb-5 text-sm text-brand-muted">{f.a}</p>
        </details>
      ))}
    </div>
  );
};

const Contact: React.FC = () => {
  const { config, user } = useSession();
  const blank = { name: user?.full_name || '', email: user?.email || '', phone: user?.phone || '', type: ENQUIRY_TYPES[0], message: '', website: '' };
  const [f, setF] = useState(blank);
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  return (
    <div className="grid gap-8 lg:grid-cols-[3fr_2fr]">
      {sent ? (
        <Alert tone="success" title="Thanks, we have your enquiry" className="self-start">Your reference is {sent}. We will reply to {f.email}. <button type="button" className="font-semibold underline" onClick={() => { setF(blank); setSent(null); }}>Send another</button></Alert>
      ) : (
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              const r = await api.submitEnquiry({ name: f.name, email: f.email, phone: f.phone, business_type: f.type, message: f.message, website: f.website });
              setSent(r.reference_code || 'on file');
            } catch (err) {
              setError(errorText(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Name" autoComplete="name" required maxLength={120} value={f.name} onChange={set('name')} />
            <TextField label="Phone" type="tel" autoComplete="tel" optional maxLength={32} value={f.phone} onChange={set('phone')} />
            <TextField label="Email" type="email" autoComplete="email" required value={f.email} onChange={set('email')} />
            <SelectField label="What is it about?" value={f.type} onChange={set('type')} options={ENQUIRY_TYPES.map((t) => ({ value: t, label: t }))} />
          </div>
          <TextArea label="Message" required rows={5} maxLength={5000} value={f.message} onChange={set('message')} />
          {/* Only automated spam fills this in. */}
          <div className="hidden" aria-hidden="true"><label>Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => set('website')(e.target.value)} /></label></div>
          {error && <Alert tone="error">{error}</Alert>}
          <Button type="submit" busy={busy}>Send enquiry</Button>
          <p className="text-xs text-brand-muted">We use your details to answer you. See our <a href="#privacy" className="underline">privacy notice</a>.</p>
        </form>
      )}
      {config && (
        <address className="space-y-4 text-sm not-italic">
          <p className="flex gap-3"><Phone className="h-5 w-5 shrink-0 text-brand-muted" aria-hidden /><a className="underline" href={`tel:${config.kitchen_phone.replace(/\s/g, '')}`}>{config.kitchen_phone}</a></p>
          <p className="flex gap-3"><Mail className="h-5 w-5 shrink-0 text-brand-muted" aria-hidden /><a className="break-all underline" href={`mailto:${config.kitchen_email}`}>{config.kitchen_email}</a></p>
          <p className="flex gap-3"><MapPin className="h-5 w-5 shrink-0 text-brand-muted" aria-hidden />{config.kitchen_address}</p>
        </address>
      )}
    </div>
  );
};
