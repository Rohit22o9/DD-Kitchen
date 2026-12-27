/**
 * Daily Drop API client.
 *
 * The backend is the single source of truth. There are no localStorage
 * databases, no client-side passwords, no direct Google Sheets calls and no
 * "silent success" fallbacks: if the server says no, the user sees why.
 */
import type {
  KitchenConfig,
  Booking,
  BookingCreateInput,
  AvailabilityData,
  DayAvailabilitySummary,
  BlockedSlot,
  Enquiry,
  EnquiryInput,
  User,
  UserAuthResponse,
  StorageBooking,
  StorageType,
  StorageDurationType,
  StorageAvailability,
  Invoice,
  SlotCheckResult,
  AdjustmentNote,
  BankReconcileResult,
  Page,
  StaffDashboard,
  CalendarData,
  BookingQuery,
  StaffBookingInput,
  BookingChanges,
  StatusChange,
  StorageBay,
  Report,
  InvoiceSummary,
  CustomInvoiceInput,
  StaffDirectory,
  StaffRole,
  PasswordInvite,
  AuditEntry,
  SystemStatus,
  DocumentKind,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');

export const PERTH_TIMEZONE = 'Australia/Perth';
const PERTH_OFFSET_MS = 8 * 60 * 60 * 1000; // WA has no daylight saving

// ---------------------------------------------------------------------------
// Session storage (tokens only — never passwords or business data)
//
// Customers stay signed in on their device. Staff sessions live in
// sessionStorage, so they end with the browser tab and are never left behind
// on a shared kitchen computer.
// ---------------------------------------------------------------------------
const KEYS = { user: 'dd_user_token', currentUser: 'dd_current_user', staff: 'dd_staff_token' } as const;

export type Scope = 'user' | 'staff';

const safe = (area: () => Storage) => ({
  get(key: string): string | null {
    try {
      return area().getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      area().setItem(key, value);
    } catch {
      /* private mode or quota: the session just won't persist */
    }
  },
  remove(key: string) {
    try {
      area().removeItem(key);
    } catch {
      /* ignore */
    }
  },
});
const store = safe(() => localStorage);
const staffStore = safe(() => sessionStorage);

// Remove what older versions kept in the browser (plain-text passwords, cached bookings, staff tokens).
for (const k of [
  'dd_local_users', 'dd_local_bookings', 'dd_local_storage_bookings', 'dd_local_enquiries', 'dd_local_blocked_slots', 'dd_local_config',
  'dd_local_invoices', 'dd_sheet_webhook_url', 'dd_gemini_api_key', 'dd_admin_token', 'dd_superadmin_token', 'dd_superadmin_user',
]) {
  store.remove(k);
}

const tokenFor = (scope: Scope): string | null => (scope === 'user' ? store.get(KEYS.user) : staffStore.get(KEYS.staff));

const clearScope = (scope: Scope) => {
  if (scope === 'user') {
    store.remove(KEYS.user);
    store.remove(KEYS.currentUser);
  } else {
    staffStore.remove(KEYS.staff);
  }
};

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------
export class ApiError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  scope?: Scope;
  form?: FormData;
}

async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const token = opts.scope ? tokenFor(opts.scope) : null;
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: BodyInit | undefined;
  if (opts.form) {
    body = opts.form;
  } else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { method: opts.method || 'GET', headers, body });
  } catch {
    throw new ApiError(0, 'Cannot reach the Daily Drop server. Check your connection and try again.');
  }

  const text = await res.text();
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    // Only drop the session this request used: a slow reply must not sign out someone who has just signed in again.
    if (res.status === 401 && opts.scope && token && token === tokenFor(opts.scope)) {
      clearScope(opts.scope);
      window.dispatchEvent(new CustomEvent('dd:auth-expired', { detail: { scope: opts.scope } }));
    }
    const message =
      (data && (data.error || data.message)) ||
      (res.status >= 500 ? 'The server had a problem. Please try again shortly.' : `Request failed (${res.status}).`);
    throw new ApiError(res.status, message, data?.details);
  }
  return data as T;
}

// ---------------------------------------------------------------------------
// Perth date/time helpers
// ---------------------------------------------------------------------------
/** Today's date in Perth (not the browser's or UTC's). */
export const perthToday = (): string => new Date(Date.now() + PERTH_OFFSET_MS).toISOString().slice(0, 10);

/** Add days to a YYYY-MM-DD string without any timezone conversion. */
export const addDaysToDate = (date: string, days: number): string => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export const normalizeDate = (val?: string | Date): string => {
  if (!val) return '';
  if (val instanceof Date) return new Date(val.getTime() + PERTH_OFFSET_MS).toISOString().slice(0, 10);
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  if (!Number.isNaN(d.getTime()) && /T|Z|[+-]\d{2}:?\d{2}$/.test(s)) {
    return new Date(d.getTime() + PERTH_OFFSET_MS).toISOString().slice(0, 10);
  }
  return s.slice(0, 10);
};

export const normalizeTime = (val?: string | Date): string => {
  if (!val) return '';
  if (val instanceof Date) return new Date(val.getTime() + PERTH_OFFSET_MS).toISOString().slice(11, 16);
  const s = String(val).trim();
  const m = s.match(/^(\d{1,2}):(\d{2})/);
  if (m) return `${m[1].padStart(2, '0')}:${m[2]}`;
  if (s.includes('T')) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) return new Date(d.getTime() + PERTH_OFFSET_MS).toISOString().slice(11, 16);
  }
  return s;
};

/**
 * Format a YYYY-MM-DD business date. Built in UTC and formatted in UTC so the
 * calendar day never shifts, whatever timezone the viewer's browser is in.
 */
export const formatDisplayDate = (val?: string | Date): string => {
  const clean = normalizeDate(val);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean || '—';
  const [y, m, d] = clean.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-AU', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

export const formatDisplayTime = (val?: string | Date, includeTzLabel = false): string => {
  if (!val) return '—';
  const clean = normalizeTime(val);
  if (clean === '24:00') return includeTzLabel ? '12:00 AM (midnight) AWST' : '12:00 AM (midnight)';
  const m = clean.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return clean;
  let h = parseInt(m[1], 10);
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  const out = `${h}:${m[2]} ${ampm}`;
  return includeTzLabel ? `${out} AWST` : out;
};

export const calculateEndTime = (startTime: string, durationHours = 4): string => {
  const m = normalizeTime(startTime).match(/^(\d{1,2}):(\d{2})/);
  if (!m) return '';
  const total = parseInt(m[1], 10) * 60 + parseInt(m[2], 10) + Math.round(durationHours * 60);
  return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

export const formatMoney = (n?: number): string =>
  `$${Number(n || 0).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Whole dollars without the ".00" (for price lists). */
export const formatPrice = (n?: number): string => (Number(n || 0) % 1 === 0 ? `$${Number(n || 0).toLocaleString('en-AU')}` : formatMoney(n));

/** A moment in time, shown in Perth whatever the viewer's timezone. */
export const formatDateTime = (iso?: string): string =>
  iso
    ? new Date(iso).toLocaleString('en-AU', { timeZone: PERTH_TIMEZONE, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
    : '—';

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------
const saveUserSession = (auth: UserAuthResponse) => {
  store.set(KEYS.user, auth.access_token);
  store.set(KEYS.currentUser, JSON.stringify(auth.user));
};
const saveSession = (scope: Scope, auth: UserAuthResponse) => (scope === 'user' ? saveUserSession(auth) : staffStore.set(KEYS.staff, auth.access_token));

type Params = Record<string, string | number | undefined>;
const qs = (params: Params) =>
  Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
const enc = encodeURIComponent;
const staff = <T>(path: string, method?: string, body?: unknown) => request<T>(path, { scope: 'staff', method, body });

const download = async (path: string, scope: Scope, open: boolean, fileName?: string) => {
  const token = tokenFor(scope);
  const res = await fetch(`${API_BASE}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(res.status, data?.error || 'That file is not available.');
  }
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  if (open) {
    a.target = '_blank';
    a.rel = 'noopener';
  } else {
    a.download = fileName || 'download';
  }
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
};

export const api = {
  // ---------- Public ----------
  getConfig: () => request<KitchenConfig>('/config'),

  getAvailability: (date: string) => request<AvailabilityData>(`/availability?${qs({ date })}`),

  getMonthAvailability: (year: number, month: number) =>
    request<Record<string, DayAvailabilitySummary>>(`/month-availability?${qs({ year, month })}`),

  /** Server-side check (handles overnight shifts, blocks, past times). */
  checkSlot: (booking_date: string, start_time: string, duration_hours: number) =>
    request<SlotCheckResult>(`/availability/check?${qs({ booking_date, start_time, duration_hours })}`),

  submitEnquiry: (data: EnquiryInput) =>
    request<{ enquiry: Enquiry; reference_code: string }>('/enquiries', { method: 'POST', body: data }).then((r) => r.enquiry),

  // ---------- Customer auth ----------
  async userSignUp(data: {
    email: string;
    password: string;
    full_name: string;
    business_name?: string;
    abn?: string;
    phone?: string;
    terms_accepted: boolean;
  }): Promise<UserAuthResponse> {
    const auth = await request<UserAuthResponse>('/auth/signup', {
      method: 'POST',
      body: {
        email: data.email.trim().toLowerCase(),
        password: data.password,
        full_name: data.full_name.trim(),
        business_name: data.business_name?.trim() || undefined,
        abn: data.abn?.trim() || undefined,
        phone: data.phone?.trim() || undefined,
        terms_accepted: data.terms_accepted,
      },
    });
    saveUserSession(auth);
    return auth;
  },

  async userLogin(email: string, password: string, otp?: string): Promise<UserAuthResponse> {
    const auth = await request<UserAuthResponse>('/auth/login', {
      method: 'POST',
      body: { email: email.trim().toLowerCase(), password, otp: otp || undefined },
    });
    saveUserSession(auth);
    return auth;
  },

  getCurrentUser(): User | null {
    if (!store.get(KEYS.user)) return null;
    try {
      const raw = store.get(KEYS.currentUser);
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  },

  getUserToken: () => store.get(KEYS.user),

  forgotPassword: (email: string) =>
    request<{ message: string }>('/auth/forgot-password', { method: 'POST', body: { email: email.trim().toLowerCase() } }),

  /** Returns the new session when the account has no 2FA; otherwise just a message. */
  async resetPassword(token: string, newPassword: string): Promise<{ message?: string; user?: User }> {
    const res = await request<Partial<UserAuthResponse> & { message?: string }>('/auth/reset-password', {
      method: 'POST',
      body: { token, new_password: newPassword },
    });
    if (res.access_token && res.user && res.user.role === 'hirer') saveUserSession(res as UserAuthResponse);
    return { message: res.message, user: res.user };
  },

  async verifyEmail(token: string): Promise<User> {
    const res = await request<{ user: User }>('/auth/verify-email', { method: 'POST', body: { token } });
    const current = api.getCurrentUser();
    if (current && current.email === res.user.email) store.set(KEYS.currentUser, JSON.stringify(res.user));
    return res.user;
  },

  resendVerification: () => request<{ message: string }>('/auth/resend-verification', { method: 'POST', scope: 'user' }),

  async changePassword(currentPassword: string, newPassword: string, scope: Scope = 'user'): Promise<User> {
    const res = await request<UserAuthResponse>('/auth/password', {
      method: 'POST',
      scope,
      body: { current_password: currentPassword, new_password: newPassword },
    });
    saveSession(scope, res);
    return res.user;
  },

  // ---------- Two-factor authentication (any signed-in scope) ----------
  twoFactorSetup: (scope: Scope) => request<{ secret: string; otpauth_url: string }>('/auth/2fa/setup', { method: 'POST', scope }),

  async twoFactorEnable(scope: Scope, code: string): Promise<UserAuthResponse> {
    const res = await request<UserAuthResponse>('/auth/2fa/enable', { method: 'POST', scope, body: { code } });
    saveSession(scope, res);
    return res;
  },

  async twoFactorDisable(scope: Scope, password: string, code: string): Promise<UserAuthResponse> {
    const res = await request<UserAuthResponse>('/auth/2fa/disable', { method: 'POST', scope, body: { password, code } });
    saveSession(scope, res);
    return res;
  },

  /** End the session on the server too. The browser copy goes even if the server can't be reached. */
  async logout(scope: Scope) {
    const pending = tokenFor(scope) ? request('/auth/logout', { method: 'POST', scope }).catch(() => undefined) : undefined;
    clearScope(scope);
    await pending;
  },

  async logoutEverywhere(scope: Scope) {
    await request('/auth/logout-all', { method: 'POST', scope });
    clearScope(scope);
  },

  exportMyData: () => download('/auth/export', 'user', false, `daily-drop-my-data-${perthToday()}.json`),

  openMyDocument: (kind: DocumentKind) => download(`/auth/documents/${kind}`, 'user', true),

  /** Re-validate the stored session with the server. */
  async refreshCurrentUser(): Promise<User | null> {
    if (!store.get(KEYS.user)) return null;
    try {
      const user = await request<User>('/auth/me', { scope: 'user' });
      store.set(KEYS.currentUser, JSON.stringify(user));
      return user;
    } catch (err) {
      // Offline or a server restart is not a sign-out: keep the stored session.
      return err instanceof ApiError && err.status === 401 ? null : api.getCurrentUser();
    }
  },

  async updateUserProfile(data: Partial<Pick<User, 'full_name' | 'business_name' | 'abn' | 'phone'>>): Promise<User> {
    const res = await request<{ user: User }>('/auth/profile', { method: 'PUT', scope: 'user', body: data });
    store.set(KEYS.currentUser, JSON.stringify(res.user));
    return res.user;
  },

  async uploadDocument(kind: DocumentKind, file: File): Promise<User> {
    const form = new FormData();
    form.append('file', file);
    const res = await request<{ user: User }>(`/auth/documents/${kind}`, { method: 'POST', scope: 'user', form });
    store.set(KEYS.currentUser, JSON.stringify(res.user));
    return res.user;
  },

  // ---------- Customer bookings ----------
  createBooking: (data: BookingCreateInput) =>
    request<Booking>('/bookings', { method: 'POST', scope: 'user', body: { ...data, terms_accepted: true } }),

  getBookingByRef: (referenceCode: string) => request<Booking>(`/bookings/${encodeURIComponent(referenceCode)}`, { scope: 'user' }),

  createRecurring: (data: {
    booking_date: string;
    start_time: string;
    duration_hours: number;
    frequency: 'weekly' | 'fortnightly';
    occurrences: number;
    phone: string;
    intended_use?: string;
    team_size?: number;
    additional_notes?: string;
  }) =>
    request<{ series_id: string; created: Booking[]; skipped: { booking_date: string; reason: string }[] }>('/bookings/recurring', {
      method: 'POST',
      scope: 'user',
      body: { ...data, terms_accepted: true },
    }),

  cancelBooking: (referenceCode: string) =>
    request<Booking>(`/bookings/${encodeURIComponent(referenceCode)}/cancel`, { method: 'POST', scope: 'user' }),

  /** Tell the kitchen a transfer has been made. Staff still confirm it against the bank. */
  notePaymentSent: (kind: 'kitchen' | 'storage', referenceCode: string, reference?: string) =>
    request<Booking | StorageBooking>(`/${kind === 'kitchen' ? 'bookings' : 'storage-bookings'}/${enc(referenceCode)}/payment-notice`, {
      method: 'POST',
      scope: 'user',
      body: { reference: reference || undefined },
    }),

  cancelStorageBooking: (referenceCode: string) =>
    request<StorageBooking>(`/storage-bookings/${enc(referenceCode)}/cancel`, { method: 'POST', scope: 'user' }),

  getUserBookings: () => request<Booking[]>('/auth/bookings', { scope: 'user' }),

  getUserStorageBookings: () => request<StorageBooking[]>('/auth/storage-bookings', { scope: 'user' }),

  getUserInvoices: () => request<Invoice[]>('/auth/invoices', { scope: 'user' }),

  checkStorageAvailability: (startDate: string, endDate: string, durationType: StorageDurationType = 'custom') =>
    request<StorageAvailability>(`/storage/availability?${qs({ start_date: startDate, end_date: endDate, duration_type: durationType })}`),

  createStorageBooking: (data: {
    full_name: string;
    business_name?: string;
    abn?: string;
    email: string;
    phone: string;
    storage_type: StorageType;
    start_date: string;
    end_date: string;
    duration_type: StorageDurationType;
    special_requirements?: string;
  }) => request<StorageBooking>('/storage-bookings', { method: 'POST', scope: 'user', body: { ...data, terms_accepted: true } }),

  // ---------- Staff session ----------
  async staffLogin(username: string, password: string, otp?: string): Promise<UserAuthResponse> {
    const res = await request<UserAuthResponse>('/admin/login', {
      method: 'POST',
      body: { username: username.trim().toLowerCase(), password, otp: otp || undefined },
    });
    saveSession('staff', res);
    return res;
  },
  hasStaffSession: () => Boolean(staffStore.get(KEYS.staff)),
  staffMe: () => staff<User>('/auth/me'),

  // ---------- Staff: day to day ----------
  staffDashboard: () => staff<StaffDashboard>('/admin/dashboard'),
  staffCalendar: (from: string, to: string) => staff<CalendarData>(`/admin/calendar?${qs({ from, to })}`),

  staffBookings: (q: BookingQuery) => staff<Page<Booking>>(`/admin/bookings?${qs({ page: 1, limit: 25, ...q })}`),
  staffBooking: (ref: string) => staff<Booking>(`/bookings/${enc(ref)}`),
  staffCreateBooking: (body: StaffBookingInput) => staff<Booking>('/admin/bookings', 'POST', body),
  staffModifyBooking: (ref: string, body: BookingChanges) => staff<Booking>(`/admin/bookings/${enc(ref)}`, 'PATCH', body),
  staffUpdateBooking: (ref: string, body: StatusChange) => staff<Booking>(`/admin/bookings/${enc(ref)}/status`, 'PATCH', body),
  staffDeleteBooking: (ref: string) => staff<{ success: boolean }>(`/admin/bookings/${enc(ref)}`, 'DELETE'),

  staffStorageBays: () => staff<StorageBay[]>('/admin/storage-bays'),
  staffStorage: (q: Params) => staff<Page<StorageBooking>>(`/admin/storage-bookings?${qs({ page: 1, ...q })}`),
  staffUpdateStorage: (ref: string, body: StatusChange) => staff<StorageBooking>(`/admin/storage-bookings/${enc(ref)}/status`, 'PATCH', body),

  staffCustomers: (q: Params) => staff<Page<User>>(`/admin/users?${qs({ page: 1, ...q })}`),
  staffCustomer: (id: string) => staff<{ user: User; bookings: Booking[]; storage: StorageBooking[] }>(`/admin/users/${enc(id)}`),
  staffSetCustomerDisabled: (id: string, disabled: boolean, reason?: string) => staff<User>(`/admin/users/${enc(id)}`, 'PATCH', { disabled, reason }),
  staffOpenDocument: (userId: string, kind: DocumentKind) => download(`/admin/users/${enc(userId)}/documents/${kind}`, 'staff', true),

  staffEnquiries: (q: Params) => staff<Page<Enquiry>>(`/admin/enquiries?${qs({ page: 1, ...q })}`),
  staffUpdateEnquiry: (id: string, body: { status?: string; staff_notes?: string }) =>
    staff<{ enquiry: Enquiry }>(`/admin/enquiries/${enc(id)}/status`, 'PATCH', body).then((r) => r.enquiry),

  staffBlocks: () => staff<BlockedSlot[]>('/admin/blocked-slots'),
  staffCreateBlock: (body: { block_date: string; start_time: string; end_time: string; reason?: string }) => staff<BlockedSlot>('/admin/blocked-slots', 'POST', body),
  staffDeleteBlock: (id: string) => staff<{ success: boolean }>(`/admin/blocked-slots/${enc(id)}`, 'DELETE'),

  staffUpdateConfig: (body: Partial<KitchenConfig>) => staff<KitchenConfig>('/admin/config', 'PUT', body),

  staffReport: (from: string, to: string) => staff<Report>(`/admin/reports?${qs({ from, to })}`),
  staffExportBookings: (from: string, to: string) =>
    download(`/admin/reports/bookings.csv?${qs({ from, to })}`, 'staff', false, `bookings-${from}-to-${to}.csv`),

  // ---------- Super admin: finance ----------
  invoiceSummary: () => staff<InvoiceSummary>('/invoices/summary'),
  invoices: (q: Params) => staff<Page<Invoice>>(`/invoices?${qs({ page: 1, ...q })}`),
  invoice: (number: string) => staff<Invoice>(`/invoices/${enc(number)}`),
  payInvoice: (number: string, body: { payment_method?: string; payment_reference?: string }) =>
    staff<{ invoice: Invoice }>(`/invoices/${enc(number)}/status`, 'PATCH', { status: 'paid', ...body }).then((r) => r.invoice),
  voidInvoice: (number: string, notes: string) =>
    staff<{ invoice: Invoice }>(`/invoices/${enc(number)}/status`, 'PATCH', { status: 'void', notes }).then((r) => r.invoice),
  remindInvoice: (number: string) => staff<{ invoice: Invoice }>(`/invoices/${enc(number)}/remind`, 'POST').then((r) => r.invoice),
  createCustomInvoice: (body: CustomInvoiceInput) => staff<Invoice>('/invoices', 'POST', body),
  refundInvoice: (number: string, body: { amount: number; reason: string; method?: string; reference?: string; cancel_booking?: boolean }) =>
    staff<{ adjustment_note: AdjustmentNote; invoice: Invoice }>(`/invoices/${enc(number)}/refund`, 'POST', body),
  settleBond: (number: string, body: { refund_amount: number; forfeit_amount: number; reason?: string; reference?: string }) =>
    staff<{ invoice: Invoice }>(`/invoices/${enc(number)}/bond`, 'POST', body).then((r) => r.invoice),
  reconcileBank: (csv: string, apply: boolean) => staff<BankReconcileResult>('/invoices/reconcile', 'POST', { csv, apply }),
  askFinanceAssistant: (query: string) =>
    staff<{ answer: string; isLiveGemini: boolean; modelUsed?: string; errorNote?: string }>('/invoices/ai-query', 'POST', { query }),

  // ---------- Super admin: administration ----------
  staffAccounts: () => staff<StaffDirectory>('/superadmin/staff'),
  createStaff: (body: { full_name: string; email: string; role: StaffRole; permissions?: string[] }) =>
    staff<{ staff: User; invite: PasswordInvite }>('/superadmin/staff', 'POST', body),
  updateStaff: (id: string, body: { full_name?: string; role?: StaffRole; permissions?: string[]; disabled?: boolean }) =>
    staff<{ staff: User }>(`/superadmin/staff/${enc(id)}`, 'PATCH', body).then((r) => r.staff),
  staffPasswordLink: (id: string) => staff<{ staff: User; invite: PasswordInvite }>(`/superadmin/staff/${enc(id)}/reset-password`, 'POST'),
  staffReset2fa: (id: string) => staff<{ staff: User }>(`/superadmin/staff/${enc(id)}/reset-2fa`, 'POST').then((r) => r.staff),
  auditLogs: (q: Params) => staff<Page<AuditEntry>>(`/superadmin/audit-logs?${qs({ page: 1, ...q })}`),
  system: () => staff<SystemStatus>('/superadmin/system'),
  retryOutbox: (id?: string) => staff<{ retried: number }>(`/superadmin/system/outbox/${id ? `${enc(id)}/` : ''}retry`, 'POST'),
};
