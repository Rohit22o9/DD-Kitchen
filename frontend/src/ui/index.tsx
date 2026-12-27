import React, { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Info, Loader2, Search, X } from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { Tone } from '../lib/booking';

export const cn = (...c: ClassValue[]) => twMerge(clsx(c));

/** What to tell the person. Validation problems come back as a list of plain sentences. */
export const errorText = (err: unknown): string => {
  const details = (err as { details?: unknown })?.details;
  if (Array.isArray(details) && details.length && details.every((d) => typeof d?.message === 'string')) {
    return [...new Set(details.map((d) => d.message as string))].join(' ');
  }
  return err instanceof Error && err.message ? err.message : 'Something went wrong. Please try again.';
};

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------
type Variant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-brand-forest text-white hover:bg-brand-forest-light',
  accent: 'bg-brand-orange text-brand-dark hover:bg-brand-orange-hover',
  secondary: 'border border-[#B9C8BE] bg-white text-brand-dark hover:bg-brand-mint',
  ghost: 'text-brand-forest hover:bg-brand-mint',
  danger: 'bg-red-700 text-white hover:bg-red-800',
};
export const buttonClass = (variant: Variant = 'primary', size: 'sm' | 'md' | 'lg' = 'md', extra?: string) =>
  cn(
    'inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors disabled:opacity-50',
    size === 'sm' ? 'min-h-9 px-3 py-1.5 text-sm' : size === 'lg' ? 'min-h-12 px-6 py-3 text-base' : 'min-h-11 px-4 py-2 text-sm',
    VARIANTS[variant],
    extra
  );

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'sm' | 'md' | 'lg';
  busy?: boolean;
}
export const Button: React.FC<ButtonProps> = ({ variant, size, busy, className, children, disabled, type = 'button', ...rest }) => (
  <button type={type} className={buttonClass(variant, size, className)} disabled={disabled || busy} aria-busy={busy || undefined} {...rest}>
    {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
    {children}
  </button>
);

// ---------------------------------------------------------------------------
// Form fields
// ---------------------------------------------------------------------------
interface FieldProps {
  label: string;
  hint?: React.ReactNode;
  error?: string;
  optional?: boolean;
  className?: string;
  children: (props: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true }) => React.ReactNode;
}
/** Label, control, hint and error, tied together for screen readers. */
export const Field: React.FC<FieldProps> = ({ label, hint, error, optional, className, children }) => {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
        {optional && <span className="font-normal text-brand-muted"> (optional)</span>}
      </label>
      {children({ id, 'aria-describedby': error || hint ? `${id}-d` : undefined, 'aria-invalid': error ? true : undefined })}
      {(error || hint) && (
        <p id={`${id}-d`} className={cn('mt-1.5 text-xs', error ? 'font-medium text-red-700' : 'text-brand-muted')}>
          {error || hint}
        </p>
      )}
    </div>
  );
};

type InputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'> & Omit<FieldProps, 'children' | 'className'> & { onChange: (v: string) => void; wrapClass?: string };
export const TextField: React.FC<InputProps> = ({ label, hint, error, optional, wrapClass, className, onChange, ...rest }) => (
  <Field label={label} hint={hint} error={error} optional={optional} className={wrapClass}>
    {(p) => <input {...p} {...rest} className={cn('field', className)} onChange={(e) => onChange(e.target.value)} />}
  </Field>
);

type AreaProps = Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange'> & Omit<FieldProps, 'children' | 'className'> & { onChange: (v: string) => void; wrapClass?: string };
export const TextArea: React.FC<AreaProps> = ({ label, hint, error, optional, wrapClass, onChange, rows = 3, ...rest }) => (
  <Field label={label} hint={hint} error={error} optional={optional} className={wrapClass}>
    {(p) => <textarea {...p} {...rest} rows={rows} className="field" onChange={(e) => onChange(e.target.value)} />}
  </Field>
);

type SelectProps = Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'onChange'> &
  Omit<FieldProps, 'children' | 'className'> & { onChange: (v: string) => void; options: { value: string; label: string }[]; wrapClass?: string };
export const SelectField: React.FC<SelectProps> = ({ label, hint, error, optional, wrapClass, onChange, options, ...rest }) => (
  <Field label={label} hint={hint} error={error} optional={optional} className={wrapClass}>
    {(p) => (
      <select {...p} {...rest} className="field" onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    )}
  </Field>
);

export const Checkbox: React.FC<Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'> & { onChange: (v: boolean) => void; children: React.ReactNode }> = ({ onChange, children, className, ...rest }) => (
  <label className={cn('flex cursor-pointer items-start gap-3 text-sm', className)}>
    <input type="checkbox" {...rest} className="mt-0.5 h-5 w-5 shrink-0 accent-brand-forest" onChange={(e) => onChange(e.target.checked)} />
    <span>{children}</span>
  </label>
);

export const SearchBox: React.FC<{ label: string; value: string; onChange: (v: string) => void; placeholder?: string; wide?: boolean }> = ({ label, value, onChange, placeholder, wide }) => (
  <div className={cn('relative w-full shrink-0', !wide && 'sm:w-60')}>
    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-muted" aria-hidden />
    <input type="search" aria-label={label} placeholder={placeholder || label} value={value} onChange={(e) => onChange(e.target.value)} className="field pl-9" maxLength={100} />
  </div>
);

/** A row of filters. Scrolls sideways on phones rather than wrapping into a block. */
export function Tabs<T extends string>({ label, value, onChange, items }: { label: string; value: T; onChange: (v: T) => void; items: { value: T; label: string; count?: number }[] }) {
  return (
    <div role="group" aria-label={label} className="-mx-4 flex gap-1 overflow-x-auto px-4 py-1 sm:mx-0 sm:flex-wrap sm:px-0">
      {items.map((t) => (
        <button
          key={t.value}
          type="button"
          aria-pressed={value === t.value}
          onClick={() => onChange(t.value)}
          className={cn(
            'min-h-9 shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
            value === t.value ? 'bg-brand-forest text-white' : 'text-brand-muted hover:bg-brand-mint hover:text-brand-dark'
          )}
        >
          {t.label}
          {t.count !== undefined && t.count > 0 && <span className={cn('ml-1.5 text-xs', value === t.value ? 'text-white/80' : 'text-brand-muted')}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Layout and states
// ---------------------------------------------------------------------------
export const Card: React.FC<{ title?: React.ReactNode; action?: React.ReactNode; className?: string; flush?: boolean; children: React.ReactNode }> = ({ title, action, className, flush, children }) => (
  <section className={cn('rounded-xl border border-line bg-white shadow-card', flush && 'overflow-hidden', className)}>
    {(title || action) && (
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
        <h2 className="text-base font-semibold">{title}</h2>
        {action}
      </div>
    )}
    <div className={flush ? '' : 'p-4 sm:p-5'}>{children}</div>
  </section>
);

export const PageHeader: React.FC<{ title: string; text?: React.ReactNode; actions?: React.ReactNode }> = ({ title, text, actions }) => {
  useEffect(() => {
    const before = document.title;
    document.title = `${title} | Daily Drop`;
    return () => {
      document.title = before;
    };
  }, [title]);
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {text && <p className="mt-1 text-sm text-brand-muted">{text}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
};

const TONES: Record<Tone, string> = {
  neutral: 'bg-gray-100 text-gray-700',
  amber: 'bg-amber-100 text-amber-900',
  blue: 'bg-sky-100 text-sky-900',
  green: 'bg-green-100 text-green-900',
  red: 'bg-red-100 text-red-800',
};
export const Badge: React.FC<{ tone?: Tone; children: React.ReactNode }> = ({ tone = 'neutral', children }) => (
  <span className={cn('inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold', TONES[tone])}>{children}</span>
);

export const Alert: React.FC<{ tone?: 'info' | 'success' | 'warning' | 'error'; title?: string; className?: string; children?: React.ReactNode }> = ({ tone = 'info', title, className, children }) => {
  const look = {
    info: ['border-sky-200 bg-sky-50 text-sky-950', Info],
    success: ['border-green-200 bg-green-50 text-green-950', CheckCircle2],
    warning: ['border-amber-200 bg-amber-50 text-amber-950', AlertTriangle],
    error: ['border-red-200 bg-red-50 text-red-900', AlertCircle],
  } as const;
  const [style, Icon] = look[tone];
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cn('flex gap-3 rounded-lg border p-3 text-sm', style, className)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children}
      </div>
    </div>
  );
};

export const Loading: React.FC<{ rows?: number; label?: string }> = ({ rows = 4, label = 'Loading' }) => (
  <div role="status" className="space-y-3 p-4 sm:p-5">
    <span className="sr-only">{label}</span>
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="h-10 animate-pulse rounded-lg bg-gray-100" />
    ))}
  </div>
);

export const Empty: React.FC<{ title: string; children?: React.ReactNode; action?: React.ReactNode }> = ({ title, children, action }) => (
  <div className="px-4 py-10 text-center">
    <p className="font-semibold">{title}</p>
    {children && <p className="mx-auto mt-1 max-w-md text-sm text-brand-muted">{children}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

/** Shows loading, error (with retry) or the content for a useLoad() result. */
export function Loaded<T>({ state, rows, children }: { state: { data: T | null; error: string | null; loading: boolean; reload: () => void }; rows?: number; children: (data: T) => React.ReactNode }) {
  if (state.error)
    return (
      <div className="p-4 sm:p-5">
        <Alert tone="error" title="This could not be loaded">
          <p>{state.error}</p>
          <Button variant="secondary" size="sm" className="mt-3" onClick={state.reload} busy={state.loading}>
            Try again
          </Button>
        </Alert>
      </div>
    );
  if (!state.data) return <Loading rows={rows} />;
  return <div className={cn('transition-opacity', state.loading && 'opacity-60')}>{children(state.data)}</div>;
}

export interface Column<T> {
  header: string;
  cell: (row: T) => React.ReactNode;
  right?: boolean;
  className?: string;
}
/** The first column is the row's title and opens it. Rows become cards on phones. */
export function DataTable<T>({ caption, columns, rows, rowKey, onOpen }: { caption: string; columns: Column<T>[]; rows: T[]; rowKey: (r: T) => string; onOpen?: (r: T) => void }) {
  return (
    <table className="data-table" role="table">
      <caption className="sr-only">{caption}</caption>
      <thead role="rowgroup">
        <tr role="row">
          {columns.map((c, i) => (
            <th key={i} role="columnheader" scope="col" className={c.right ? 'text-right' : ''}>
              {c.header || <span className="sr-only">Actions</span>}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup">
        {rows.map((r) => (
          <tr key={rowKey(r)} role="row" className={onOpen ? 'cursor-pointer hover:bg-brand-cream' : ''} onClick={onOpen ? () => onOpen(r) : undefined}>
            {columns.map((c, i) => (
              <td key={i} role="cell" data-label={c.header} data-main={i === 0 ? '' : undefined} className={cn(c.right && 'md:text-right md:tabular-nums', c.className)}>
                {i === 0 && onOpen ? (
                  <button
                    type="button"
                    className="text-left font-semibold text-brand-forest underline-offset-2 hover:underline"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpen(r);
                    }}
                  >
                    {c.cell(r)}
                  </button>
                ) : (
                  <div className="min-w-0">{c.cell(r)}</div>
                )}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export const Pager: React.FC<{ page: number; pages: number; total: number; noun: string; onPage: (p: number) => void }> = ({ page, pages, total, noun, onPage }) => (
  <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm text-brand-muted sm:px-5">
    <span>
      {total.toLocaleString('en-AU')} {noun}
      {total === 1 ? '' : 's'}
    </span>
    {pages > 1 && (
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </Button>
        <span>
          Page {page} of {pages}
        </span>
        <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page">
          <ChevronRight className="h-4 w-4" aria-hidden />
        </Button>
      </div>
    )}
  </div>
);

export const Details: React.FC<{ items: [string, React.ReactNode][] }> = ({ items }) => (
  <dl className="divide-y divide-line text-sm">
    {items
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => (
        <div key={k} className="flex justify-between gap-6 py-2">
          <dt className="shrink-0 text-brand-muted">{k}</dt>
          <dd className="min-w-0 break-words text-right font-medium">{v}</dd>
        </div>
      ))}
  </dl>
);

// ---------------------------------------------------------------------------
// Dialogs. The browser's own modal <dialog> keeps focus inside, closes on Esc
// and hides the page behind it from assistive technology.
// ---------------------------------------------------------------------------
interface DialogProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
  side?: boolean;
  /** Ask before throwing away what has been typed. */
  dirty?: boolean;
}
export const Dialog: React.FC<DialogProps> = ({ title, onClose, children, footer, size = 'md', side, dirty }) => {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    const d = ref.current;
    const from = document.activeElement as HTMLElement | null;
    if (d && !d.open) d.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      d?.close();
      if (!document.querySelector('dialog[open]')) document.body.style.overflow = '';
      from?.focus?.();
    };
  }, []);
  const tryClose = () => (dirty ? setAsking(true) : onClose());
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (e.target === ref.current) tryClose();
      }}
      onMouseDown={(e) => {
        if (e.target === ref.current) tryClose();
      }}
      className={cn(
        'w-full bg-white p-0 text-brand-dark shadow-pop',
        side
          ? 'fixed inset-y-0 left-auto right-0 m-0 h-dvh max-h-none max-w-xl'
          : 'mb-0 mt-auto max-h-[92dvh] max-w-none rounded-t-2xl sm:m-auto sm:rounded-2xl',
        !side && (size === 'sm' ? 'sm:max-w-md' : size === 'lg' ? 'sm:max-w-3xl' : 'sm:max-w-xl')
      )}
    >
      <div className={cn('flex flex-col', side ? 'h-full' : 'max-h-[92dvh]')}>
        <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-3">
          <h2 id={titleId} className="text-lg font-semibold">
            {title}
          </h2>
          <button type="button" onClick={tryClose} aria-label="Close" className="-mr-2 flex h-11 w-11 items-center justify-center rounded-lg text-brand-muted hover:bg-brand-mint hover:text-brand-dark">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        {asking && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-5 py-3 text-sm" role="alert">
            <span className="font-medium">Close without saving?</span>
            <span className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => setAsking(false)}>
                Keep editing
              </Button>
              <Button size="sm" variant="danger" onClick={onClose}>
                Discard
              </Button>
            </span>
          </div>
        )}
        <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </dialog>
  );
};

// ---------------------------------------------------------------------------
// Confirmations and toasts
// ---------------------------------------------------------------------------
interface ConfirmOptions {
  title: string;
  body?: React.ReactNode;
  confirm: string;
  cancel?: string;
  danger?: boolean;
  /** Ask for a line of text (for example a reason). */
  input?: { label: string; hint?: string; required?: boolean; placeholder?: string };
  /** Runs while the dialog is open; an error is shown in it, and it stays open. */
  run: (input: string) => Promise<unknown>;
  done?: string;
}
interface Feedback {
  confirm: (o: ConfirmOptions) => void;
  toast: (message: string, tone?: 'success' | 'error') => void;
}
const FeedbackContext = createContext<Feedback | null>(null);
export const useFeedback = (): Feedback => {
  const ctx = useContext(FeedbackContext);
  if (!ctx) throw new Error('FeedbackProvider is missing');
  return ctx;
};

const ConfirmDialog: React.FC<{ options: ConfirmOptions; onClose: () => void; toast: Feedback['toast'] }> = ({ options: o, onClose, toast }) => {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const formId = useId();
  return (
    <Dialog
      title={o.title}
      size="sm"
      onClose={() => !busy && onClose()}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {o.cancel || 'Go back'}
          </Button>
          <Button type="submit" form={formId} variant={o.danger ? 'danger' : 'primary'} busy={busy}>
            {o.confirm}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="space-y-4 text-sm"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await o.run(text.trim());
            if (o.done) toast(o.done);
            onClose();
          } catch (err) {
            setError(errorText(err));
            setBusy(false);
          }
        }}
      >
        {o.body && <div className="text-brand-muted">{o.body}</div>}
        {o.input && <TextArea label={o.input.label} hint={o.input.hint} optional={!o.input.required} required={o.input.required} placeholder={o.input.placeholder} value={text} onChange={setText} rows={2} maxLength={500} />}
        {error && <Alert tone="error">{error}</Alert>}
      </form>
    </Dialog>
  );
};

export const FeedbackProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const [toasts, setToasts] = useState<{ id: number; message: string; tone: 'success' | 'error' }[]>([]);
  const next = useRef(1);
  const box = useRef<HTMLDivElement>(null);
  const toast = useCallback<Feedback['toast']>((message, tone = 'success') => {
    const id = next.current++;
    setToasts((t) => [...t.slice(-2), { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'error' ? 9000 : 5000);
  }, []);
  // Going back or to another page drops an open question, so it can't act on something no longer on screen.
  useEffect(() => {
    const drop = () => setOptions(null);
    window.addEventListener('hashchange', drop);
    return () => window.removeEventListener('hashchange', drop);
  }, []);
  // A popover sits above open dialogs; showing it again brings it to the front.
  useEffect(() => {
    const el = box.current;
    if (!el?.showPopover) return;
    if (el.matches(':popover-open')) el.hidePopover();
    if (toasts.length) el.showPopover();
  }, [toasts]);
  const value = useMemo(() => ({ toast, confirm: setOptions }), [toast]);
  return (
    <FeedbackContext.Provider value={value}>
      {children}
      {options && <ConfirmDialog options={options} onClose={() => setOptions(null)} toast={toast} />}
      <div ref={box} popover="manual" role="status" aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-4 top-auto m-0 w-auto border-0 bg-transparent p-0 sm:left-auto sm:w-96">
        {toasts.map((t) => (
          <div key={t.id} className={cn('mt-2 flex items-start gap-3 rounded-lg px-4 py-3 text-sm font-medium text-white shadow-pop', t.tone === 'error' ? 'bg-red-800' : 'bg-brand-dark')}>
            {t.tone === 'error' ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
            {t.message}
          </div>
        ))}
      </div>
    </FeedbackContext.Provider>
  );
};
