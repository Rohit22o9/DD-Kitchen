import React from 'react';
import { formatDisplayDate, formatMoney } from '../services/api';
import type { Invoice } from '../types';
import { INVOICE_KINDS, invoiceStatus } from '../lib/booking';
import { go, useRoute } from '../lib/route';
import { Alert, Badge, buttonClass, Card, DataTable, Dialog, Empty, Loaded, PageHeader } from '../ui';
import { InvoiceDocument, PrintInvoice } from '../invoice/InvoiceDocument';
import { useCustomer } from './data';

export const Invoices: React.FC = () => {
  const state = useCustomer();
  const { params } = useRoute();
  const number = params.get('number');
  const booking = params.get('booking');
  const open = state.data?.invoices.find((i) => (number ? i.invoice_number === number : booking && i.booking_reference === booking));
  const close = () => go('customer/invoices');
  const unpaid = open && (open.status === 'pending' || open.status === 'overdue');
  return (
    <>
      <PageHeader title="Invoices" text="Tax invoices, refunds and bonds for your bookings." />
      <Card flush>
        <Loaded state={state}>
          {(d) => d.invoices.length ? (
            <DataTable<Invoice>
              caption="Your invoices"
              rows={d.invoices}
              rowKey={(i) => i.invoice_number}
              onOpen={(i) => go(`customer/invoices?number=${i.invoice_number}`)}
              columns={[
                { header: 'Invoice', cell: (i) => i.invoice_number },
                { header: 'For', cell: (i) => <>{INVOICE_KINDS[i.booking_type || ''] || 'Other'}{i.booking_reference && <span className="block text-xs text-brand-muted">{i.booking_reference}</span>}</> },
                { header: 'Issued', cell: (i) => formatDisplayDate(i.issue_date) },
                { header: 'Status', cell: (i) => { const s = invoiceStatus(i); return <Badge tone={s.tone}>{s.label}</Badge>; } },
                { header: 'Amount', right: true, cell: (i) => formatMoney(i.amount_payable) },
              ]}
            />
          ) : <Empty title="No invoices yet">You get one when we approve a booking.</Empty>}
        </Loaded>
      </Card>
      {(number || booking) && state.data && (
        <Dialog title={open?.invoice_number || 'Invoice'} size="lg" onClose={close} footer={open && <><PrintInvoice invoice={open} />{unpaid && open.booking_reference && <a className={buttonClass()} href={`#customer/bookings?ref=${open.booking_reference}`}>How to pay</a>}</>}>
          {open ? <InvoiceDocument invoice={open} /> : <Alert tone="error">We can't find that invoice in your account.</Alert>}
        </Dialog>
      )}
    </>
  );
};
