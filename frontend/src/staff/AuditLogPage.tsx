import React, { useState } from 'react';
import { api, formatDateTime } from '../services/api';
import type { AuditEntry } from '../types';
import { useDebounced, useLoad } from '../lib/useLoad';
import { Card, DataTable, Details, Dialog, Empty, Loaded, PageHeader, Pager, SearchBox, SelectField } from '../ui';

const AREAS = [
  ['', 'Everything'], ['booking', 'Bookings'], ['storage', 'Storage'], ['invoice', 'Invoices'], ['bond', 'Bonds'], ['bank', 'Bank imports'], ['customer', 'Customers'], ['enquiry', 'Enquiries'],
  ['availability', 'Closed times'], ['settings', 'Prices and details'], ['staff', 'Staff accounts'], ['auth', 'Sign-ins and security'], ['report', 'Exports'], ['system', 'System'],
].map(([value, label]) => ({ value, label }));

const show = (v: unknown): string => (v === null || v === undefined || v === '' ? 'empty' : typeof v === 'object' ? JSON.stringify(v) : String(v));

export const AuditLogPage: React.FC = () => {
  const [action, setAction] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<AuditEntry | null>(null);
  const term = useDebounced(search.trim());
  const state = useLoad(() => api.auditLogs({ page, action: action ? `${action}.` : undefined, search: term }), [page, action, term]);
  return (
    <>
      <PageHeader title="Audit log" text="What staff have done, and when. Entries can't be edited or deleted here." />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end">
        <SelectField label="Area" value={action} onChange={(v) => { setAction(v); setPage(1); }} options={AREAS} wrapClass="sm:w-56" />
        <SearchBox label="Search the log" placeholder="Person, reference, action" value={search} onChange={(v) => { setSearch(v); setPage(1); }} />
      </div>
      <Card flush>
        <Loaded state={state} rows={8}>
          {(d) => d.items.length ? (
            <>
              <DataTable<AuditEntry>
                caption="Staff actions"
                rows={d.items}
                rowKey={(a) => a.id}
                onOpen={setOpen}
                columns={[
                  { header: 'What happened', cell: (a) => a.summary },
                  { header: 'Who', cell: (a) => a.actor.name || a.actor.email || 'System' },
                  { header: 'When', cell: (a) => <span className="whitespace-nowrap">{formatDateTime(a.at)}</span> },
                ]}
              />
              <Pager page={d.page} pages={d.pages} total={d.total} noun="action" onPage={setPage} />
            </>
          ) : <Empty title="No matching actions" />}
        </Loaded>
      </Card>
      {open && (
        <Dialog title="Log entry" onClose={() => setOpen(null)}>
          <p className="mb-4 font-semibold">{open.summary}</p>
          <Details items={[['Who', open.actor.name], ['Account', open.actor.email], ['When', formatDateTime(open.at)], ['Action', open.action], ['Record', open.entity_id], ['IP address', open.ip]]} />
          {open.changes && (
            <div className="mt-5">
              <h3 className="mb-2 font-semibold">Changes</h3>
              <ul className="space-y-2 text-sm">
                {Object.entries(open.changes).map(([k, c]) => <li key={k} className="rounded-lg border border-line p-3"><span className="font-medium">{k.replace(/_cents$/, ' (cents)').replace(/_/g, ' ')}</span><span className="block break-words text-brand-muted">{show(c.from)} → {show(c.to)}</span></li>)}
              </ul>
            </div>
          )}
        </Dialog>
      )}
    </>
  );
};
