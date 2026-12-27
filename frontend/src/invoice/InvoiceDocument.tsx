import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer } from 'lucide-react';
import type { Invoice } from '../types';
import { formatDisplayDate, formatMoney } from '../services/api';
import { invoiceStatus } from '../lib/booking';
import { Badge, Button, cn } from '../ui';
import logo from '../assets/images/logo.webp';

/** The tax invoice itself: used on screen for staff and customers, and for printing or saving as PDF. */
export const InvoiceDocument: React.FC<{ invoice: Invoice }> = ({ invoice: i }) => {
  const s = invoiceStatus(i);
  const cell = 'border-b border-line py-2 align-top';
  return (
    <article className="text-sm text-brand-dark">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
        <div>
          <img src={logo} alt="Daily Drop" width={168} height={32} className="mb-3 h-8 w-auto" />
          <p className="font-semibold">{i.seller?.legal_name}</p>
          {i.seller?.trading_name && i.seller.trading_name !== i.seller.legal_name && <p>Trading as {i.seller.trading_name}</p>}
          {i.seller?.abn && <p>ABN {i.seller.abn}</p>}
          <p className="text-brand-muted">{i.seller?.address}</p>
          <p className="text-brand-muted">{[i.seller?.phone, i.seller?.email].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="text-right">
          <p className="text-xl font-bold">{i.document_title || 'Tax Invoice'}</p>
          <p className="font-medium">{i.invoice_number}</p>
          <p className="mt-1">Issued {formatDisplayDate(i.issue_date)}</p>
          <p>Due {formatDisplayDate(i.due_date)}</p>
          <p className="mt-2"><Badge tone={s.tone}>{s.label}</Badge></p>
        </div>
      </header>
      <section className="grid gap-4 py-4 sm:grid-cols-2">
        <div>
          <p className="text-xs font-semibold text-brand-muted">Billed to</p>
          <p className="font-medium">{i.business_name || i.customer_name}</p>
          {i.business_name && <p>{i.customer_name}</p>}
          {i.abn && <p>ABN {i.abn}</p>}
          <p className="break-all">{i.email}</p>
          <p>{i.phone}</p>
        </div>
        <div>
          {i.booking_reference && <><p className="text-xs font-semibold text-brand-muted">Booking</p><p className="font-medium">{i.booking_reference}</p></>}
          {i.service_date_range && <p>{i.service_date_range}</p>}
        </div>
      </section>
      <table className="w-full">
        <thead>
          <tr className="text-left text-xs text-brand-muted">
            <th scope="col" className={cell}>Description</th>
            <th scope="col" className={cn(cell, 'whitespace-nowrap pl-4 text-right')}>Ex GST</th>
            <th scope="col" className={cn(cell, 'whitespace-nowrap pl-4 text-right')}>GST</th>
            <th scope="col" className={cn(cell, 'whitespace-nowrap pl-4 text-right')}>Total</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {i.line_items.map((l, n) => (
            <tr key={n}>
              <td className={cn(cell, 'pr-3')}>{l.description}{(l.quantity || 1) !== 1 && <span className="text-brand-muted"> ({l.quantity} × {formatMoney(l.unit_price)})</span>}</td>
              <td className={cn(cell, 'whitespace-nowrap pl-4 text-right')}>{formatMoney(l.total)}</td>
              <td className={cn(cell, 'whitespace-nowrap pl-4 text-right')}>{formatMoney(l.gst)}</td>
              <td className={cn(cell, 'whitespace-nowrap pl-4 text-right')}>{formatMoney(l.total_inc_gst)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="ml-auto mt-4 max-w-xs space-y-1 tabular-nums">
        {([
          ['Subtotal (ex GST)', i.subtotal],
          ['GST', i.gst],
          ['Total inc GST', i.total_amount],
          ...(i.security_deposit ? [['Refundable bond (no GST)', i.security_deposit]] : []),
        ] as [string, number][]).map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4"><dt>{k}</dt><dd>{formatMoney(v)}</dd></div>
        ))}
        <div className="flex justify-between gap-4 border-t border-line pt-2 text-base font-bold"><dt>{i.status === 'paid' ? 'Total paid' : 'Amount to pay'}</dt><dd>{formatMoney(i.amount_payable)}</dd></div>
        {i.paid_at && <div className="flex justify-between gap-4 text-brand-muted"><dt>Paid</dt><dd>{formatDisplayDate(i.paid_at)}, {i.payment_method}</dd></div>}
      </dl>
      {(i.adjustments?.length || i.bond_settled_at || i.void_reason || i.notes) && (
        <section className="mt-5 space-y-3 border-t border-line pt-4">
          {i.adjustments?.map((a) => (
            <div key={a.note_number}>
              <p className="font-semibold">Adjustment note {a.note_number}</p>
              <p>{formatDisplayDate(a.issue_date)}: refunded {formatMoney(a.amount)} (GST {formatMoney(a.gst)}). {a.reason}</p>
            </div>
          ))}
          {i.bond_settled_at && (
            <div>
              <p className="font-semibold">Bond settled {formatDisplayDate(i.bond_settled_at)}</p>
              <p>Returned {formatMoney(i.bond_refunded)}{i.bond_forfeited ? `, kept ${formatMoney(i.bond_forfeited)} (GST ${formatMoney(i.bond_forfeit_gst)})` : ''}. {i.bond_reason}</p>
            </div>
          )}
          {i.void_reason && <p><span className="font-semibold">Void:</span> {i.void_reason}</p>}
          {i.notes && <p className="whitespace-pre-wrap text-brand-muted">{i.notes}</p>}
        </section>
      )}
    </article>
  );
};

/** Prints only the invoice. "Save as PDF" is in every browser's print window. */
export const PrintInvoice: React.FC<{ invoice: Invoice }> = ({ invoice }) => {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (!printing) return;
    const title = document.title;
    document.title = invoice.invoice_number;
    document.body.classList.add('printing-document');
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done);
    const t = setTimeout(() => window.print(), 100);
    return () => {
      clearTimeout(t);
      window.removeEventListener('afterprint', done);
      document.title = title;
      document.body.classList.remove('printing-document');
    };
  }, [printing, invoice.invoice_number]);
  return (
    <>
      <Button variant="secondary" onClick={() => setPrinting(true)}><Printer className="h-4 w-4" aria-hidden /> Print or save PDF</Button>
      {printing && createPortal(<div className="print-only"><InvoiceDocument invoice={invoice} /></div>, document.body)}
    </>
  );
};
