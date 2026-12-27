import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3, CalendarDays, CalendarX2, ClipboardList, FileText, Home, LogOut, Menu, MessageSquare, Package, ScrollText, Server, Settings, UserCog, UserRound, Users, Wallet, X,
} from 'lucide-react';
import { api, ApiError } from '../services/api';
import type { KitchenConfig, Permission, User } from '../types';
import { go, useRoute } from '../lib/route';
import { Alert, Button, cn, errorText, Loading, TextField } from '../ui';
import { TwoFactorSetup } from '../components/account/TwoFactorSetup';
import logo from '../assets/images/logo.webp';
import { StaffContext } from './context';
import { Overview } from './Overview';
import { Bookings } from './Bookings';
import { CalendarPage } from './CalendarPage';
import { Customers } from './Customers';
import { Storage } from './Storage';
import { Enquiries } from './Enquiries';
import { Availability } from './Availability';
import { Reports } from './Reports';
import { SettingsPage } from './SettingsPage';
import { Finance } from './Finance';
import { Team } from './Team';
import { AuditLogPage } from './AuditLogPage';
import { SystemPage } from './SystemPage';
import { StaffAccount } from './StaffAccount';

const IDLE_MINUTES = 30;

interface NavItem {
  path: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  need?: Permission | 'super';
  page: React.ComponentType;
}
const NAV: { heading?: string; items: NavItem[] }[] = [
  {
    items: [
      { path: '', label: 'Overview', icon: Home, page: Overview },
      { path: 'bookings', label: 'Bookings', icon: ClipboardList, need: 'bookings', page: Bookings },
      { path: 'calendar', label: 'Calendar', icon: CalendarDays, need: 'bookings', page: CalendarPage },
      { path: 'storage', label: 'Storage', icon: Package, need: 'storage', page: Storage },
      { path: 'enquiries', label: 'Enquiries', icon: MessageSquare, need: 'enquiries', page: Enquiries },
      { path: 'customers', label: 'Customers', icon: Users, need: 'customers', page: Customers },
    ],
  },
  {
    heading: 'Kitchen',
    items: [
      { path: 'availability', label: 'Closed times', icon: CalendarX2, need: 'availability', page: Availability },
      { path: 'reports', label: 'Reports', icon: BarChart3, need: 'reports', page: Reports },
      { path: 'settings', label: 'Prices and details', icon: Settings, need: 'settings', page: SettingsPage },
    ],
  },
  {
    heading: 'Super admin',
    items: [
      { path: 'finance', label: 'Invoices and bonds', icon: Wallet, need: 'super', page: Finance },
      { path: 'team', label: 'Staff accounts', icon: UserCog, need: 'super', page: Team },
      { path: 'audit', label: 'Audit log', icon: ScrollText, need: 'super', page: AuditLogPage },
      { path: 'system', label: 'System', icon: Server, need: 'super', page: SystemPage },
    ],
  },
];

const StaffLogin: React.FC<{ onDone: (u: User, setup2fa: boolean) => void; notice?: string }> = ({ onDone, notice }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [needOtp, setNeedOtp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <img src={logo} alt="Daily Drop" width={210} height={40} className="mx-auto mb-6 h-10 w-auto" />
        <form
          className="space-y-4 rounded-xl border border-line bg-white p-6 shadow-card"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              const res = await api.staffLogin(email, password, otp);
              onDone(res.user, Boolean(res.two_factor_setup_required));
            } catch (err) {
              const wantsOtp = err instanceof ApiError && Boolean((err.details as { otp_required?: boolean })?.otp_required);
              if (wantsOtp && !needOtp) setNeedOtp(true);
              else setError(errorText(err));
              setOtp('');
            } finally {
              setBusy(false);
            }
          }}
        >
          <h1 className="text-xl font-bold">Staff sign in</h1>
          {notice && !error && <Alert>{notice}</Alert>}
          {error && <Alert tone="error">{error}</Alert>}
          <TextField label="Email" type="email" autoComplete="username" required value={email} onChange={setEmail} readOnly={needOtp} />
          <TextField label="Password" type="password" autoComplete="current-password" required value={password} onChange={setPassword} readOnly={needOtp} />
          {needOtp && (
            <TextField label="Code from your authenticator app" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus value={otp} onChange={(v) => setOtp(v.replace(/\D/g, ''))} />
          )}
          <Button type="submit" className="w-full" busy={busy}>
            Sign in
          </Button>
          {needOtp && (
            <Button variant="ghost" className="w-full" onClick={() => { setNeedOtp(false); setPassword(''); setError(null); }}>
              Use a different account
            </Button>
          )}
          <p className="text-xs text-brand-muted">Forgot your password? Ask a super admin for a new link.</p>
        </form>
        <p className="mt-4 text-center text-sm">
          <a href="#" className="text-brand-forest underline">
            Back to the website
          </a>
        </p>
      </div>
    </main>
  );
};

export const StaffApp: React.FC<{ config: KitchenConfig | null; onConfig: (c: KitchenConfig) => void }> = ({ config, onConfig }) => {
  const { segments } = useRoute();
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(() => api.hasStaffSession());
  const [checkError, setCheckError] = useState<string | null>(null);
  const [setup2fa, setSetup2fa] = useState(false);
  const [notice, setNotice] = useState<string>();
  const [menu, setMenu] = useState(false);
  const [version, setVersion] = useState(0);
  const changed = useCallback(() => setVersion((v) => v + 1), []);
  const heading = useRef<HTMLElement>(null);

  const check = useCallback(() => {
    setChecking(true);
    setCheckError(null);
    api
      .staffMe()
      .then(setUser)
      .catch((err) => {
        if (!(err instanceof ApiError && err.status === 401)) setCheckError(errorText(err));
      })
      .finally(() => setChecking(false));
  }, []);
  useEffect(() => {
    if (api.hasStaffSession()) check();
  }, [check]);

  useEffect(() => {
    const onExpired = (e: Event) => {
      if ((e as CustomEvent).detail?.scope !== 'staff') return;
      setUser(null);
      setNotice('Your session has ended. Please sign in again.');
    };
    window.addEventListener('dd:auth-expired', onExpired);
    return () => window.removeEventListener('dd:auth-expired', onExpired);
  }, []);

  const signOut = useCallback((why?: string) => {
    void api.logout('staff');
    setUser(null);
    setNotice(why);
    if (!why) go('admin'); // whoever signs in next starts at the overview
  }, []);

  // An unattended kitchen computer must not stay signed in.
  useEffect(() => {
    if (!user) return;
    let last = Date.now();
    const touch = () => {
      last = Date.now();
    };
    const events = ['pointerdown', 'keydown', 'scroll'] as const;
    events.forEach((n) => window.addEventListener(n, touch, { passive: true, capture: true }));
    const t = setInterval(() => {
      if (Date.now() - last > IDLE_MINUTES * 60000) signOut(`You were signed out after ${IDLE_MINUTES} minutes without activity.`);
    }, 30000);
    return () => {
      clearInterval(t);
      events.forEach((n) => window.removeEventListener(n, touch, { capture: true }));
    };
  }, [user, signOut]);

  const path = segments[1] || '';
  useEffect(() => {
    setMenu(false);
    window.scrollTo(0, 0);
  }, [path]);

  const isSuper = user?.role === 'super_admin';
  const can = useCallback((p: Permission) => isSuper || Boolean(user?.permissions?.includes(p)), [isSuper, user]);
  const ctx = useMemo(() => (user ? { user, isSuper, can, config, setConfig: onConfig, version, changed } : null), [user, isSuper, can, config, onConfig, version, changed]);

  if (checking) return <div className="mx-auto max-w-3xl p-6"><Loading label="Checking your session" /></div>;
  if (checkError)
    return (
      <main className="mx-auto max-w-md p-6">
        <Alert tone="error" title="The staff console could not load">
          <p>{checkError}</p>
          <Button size="sm" variant="secondary" className="mt-3" onClick={check}>Try again</Button>
        </Alert>
      </main>
    );
  if (!user || !ctx) return <StaffLogin notice={notice} onDone={(u, needs) => { setSetup2fa(needs); setNotice(undefined); setUser(u); }} />;
  if (setup2fa)
    return (
      <main className="flex min-h-screen items-center justify-center p-4">
        <div className="w-full max-w-md rounded-xl border border-line bg-white p-6 shadow-card">
          <TwoFactorSetup scope="staff" onDone={() => { setSetup2fa(false); check(); }} onCancel={() => { setSetup2fa(false); signOut(); }} />
        </div>
      </main>
    );

  const allowed = (i: NavItem) => !i.need || (i.need === 'super' ? isSuper : can(i.need));
  const groups = NAV.map((g) => ({ ...g, items: g.items.filter(allowed) })).filter((g) => g.items.length);
  const current = NAV.flatMap((g) => g.items).find((i) => i.path === path);
  const Page = path === 'account' ? StaffAccount : current && allowed(current) ? current.page : null;

  const nav = (
    <nav aria-label="Staff console" className="flex h-full flex-col gap-5 overflow-y-auto p-3">
      {groups.map((g, i) => (
        <div key={i}>
          {g.heading && <p className="mb-1 px-3 text-xs font-semibold text-brand-muted">{g.heading}</p>}
          <ul className="space-y-0.5">
            {g.items.map((item) => (
              <li key={item.path}>
                <a
                  href={`#admin${item.path ? `/${item.path}` : ''}`}
                  aria-current={path === item.path ? 'page' : undefined}
                  className={cn('flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium', path === item.path ? 'bg-brand-mint text-brand-forest' : 'text-brand-muted hover:bg-brand-mint/60 hover:text-brand-dark')}
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div className="mt-auto border-t border-line pt-3 text-sm">
        <a href="#admin/account" aria-current={path === 'account' ? 'page' : undefined} className={cn('flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 hover:bg-brand-mint/60', path === 'account' && 'bg-brand-mint')}>
          <UserRound className="h-4 w-4 shrink-0" />
          <span className="min-w-0">
            <span className="block truncate font-medium">{user.full_name}</span>
            <span className="block text-xs text-brand-muted">{isSuper ? 'Super admin' : 'Staff'}</span>
          </span>
        </a>
        <button type="button" onClick={() => signOut()} className="flex min-h-10 w-full items-center gap-3 rounded-lg px-3 py-2 text-brand-muted hover:bg-brand-mint/60 hover:text-brand-dark">
          <LogOut className="h-4 w-4" /> Sign out
        </button>
        <a href="#" className="flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-brand-muted hover:bg-brand-mint/60 hover:text-brand-dark">
          <FileText className="h-4 w-4" /> View website
        </a>
      </div>
    </nav>
  );

  return (
    <StaffContext.Provider value={ctx}>
      <a href="#main" onClick={(e) => { e.preventDefault(); heading.current?.focus(); }} className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2">
        Skip to content
      </a>
      <div className="lg:grid lg:min-h-screen lg:grid-cols-[15rem_1fr]">
        <aside className="hidden border-r border-line bg-white lg:block">
          <div className="sticky top-0 flex h-screen flex-col">
            <a href="#admin" className="flex h-16 shrink-0 items-center px-5"><img src={logo} alt="Daily Drop staff console" width={147} height={28} className="h-7 w-auto" /></a>
            <div className="min-h-0 flex-1">{nav}</div>
          </div>
        </aside>
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-white px-4 lg:hidden">
          <a href="#admin"><img src={logo} alt="Daily Drop staff console" width={137} height={26} className="h-6 w-auto" /></a>
          <button type="button" aria-expanded={menu} aria-controls="staff-menu" onClick={() => setMenu(!menu)} className="flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium hover:bg-brand-mint">
            {menu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />} Menu
          </button>
        </header>
        {menu && <div id="staff-menu" className="fixed inset-x-0 bottom-0 top-14 z-30 bg-white lg:hidden">{nav}</div>}
        <main id="main" ref={heading} tabIndex={-1} className="min-w-0 px-4 py-6 outline-none focus-visible:ring-0 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            {Page ? <Page /> : (
              <Alert tone="warning" title="You can't open this page">
                <p>Your account does not include it. A super admin can change your permissions.</p>
                <Button size="sm" variant="secondary" className="mt-3" onClick={() => go('admin')}>Go to the overview</Button>
              </Alert>
            )}
          </div>
        </main>
      </div>
    </StaffContext.Provider>
  );
};
