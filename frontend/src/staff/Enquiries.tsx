import React, { useEffect, useState } from 'react';
import { Mail, Phone } from 'lucide-react';
import { api, formatDateTime } from '../services/api';
import type { Enquiry } from '../types';
import type { Tone } from '../lib/booking';
import { go, useRoute } from '../lib/route';
import { useDebounced, useLoad } from '../lib/useLoad';
import { Alert, Badge, Button, Card, DataTable, Details, Dialog, Empty, errorText, Loaded, PageHeader, Pager, SearchBox, SelectField, Tabs, TextArea, useFeedback } from '../ui';
import { useStaff } from './context';

const STATUS: Record<Enquiry['status'], { label: string; tone: Tone }> = {
  new: { label: 'New', tone: 'amber' },
  contacted: { label: 'Contacted', tone: 'blue' },
  quoted: { label: 'Quoted', tone: 'blue' },
  closed: { label: 'Closed', tone: 'neutral' },
};

export const Enquiries: React.FC = () => {
  const { version } = useStaff();
  const { params } = useRoute();
  const openId = params.get('id');
  const [status, setStatus] = useState('open');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Enquiry | null>(null);
  const term = useDebounced(search.trim());
  const state = useLoad(() => api.staffEnquiries({ page, status: status === 'all' ? undefined : status, search: term }), [page, status, term, version]);
  // The overview links straight to an enquiry.
  useEffect(() => {
    const e = openId && state.data?.items.find((x) => String(x.id) === openId);
    if (e) {
      setOpen(e);
      go('admin/enquiries', { replace: true });
    }
  }, [openId, state.data]);
  return (
    <>
      <PageHeader title="Enquiries" text="Messages from the website and from customers." />
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs label="Show" value={status} onChange={(v) => { setStatus(v); setPage(1); }} items={[{ value: 'open', label: 'Open' }, { value: 'new', label: 'New' }, { value: 'closed', label: 'Closed' }, { value: 'all', label: 'All' }]} />
        <SearchBox label="Search enquiries" value={search} onChange={(v) => { setSearch(v); setPage(1); }} />
      </div>
      <Card flush>
        <Loaded state={state}>
          {(d) =>
            d.items.length ? (
              <>
                <DataTable<Enquiry>
                  caption="Enquiries"
                  rows={d.items}
                  rowKey={(e) => String(e.id)}
                  onOpen={setOpen}
                  columns={[
                    { header: 'From', cell: (e) => e.full_name || e.email },
                    { header: 'Message', cell: (e) => <span className="line-clamp-2 md:max-w-md">{e.message}</span> },
                    { header: 'About', cell: (e) => e.business_type || e.rental_type },
                    { header: 'Status', cell: (e) => <Badge tone={STATUS[e.status].tone}>{STATUS[e.status].label}</Badge> },
                    { header: 'Received', cell: (e) => <span className="whitespace-nowrap">{formatDateTime(e.created_at)}</span> },
                  ]}
                />
                <Pager page={d.page} pages={d.pages} total={d.total} noun="message" onPage={setPage} />
              </>
            ) : (
              <Empty title={term ? 'No enquiries match that search' : 'No enquiries here'} />
            )
          }
        </Loaded>
      </Card>
      {open && <EnquiryPanel enquiry={open} onClose={() => setOpen(null)} />}
    </>
  );
};

const EnquiryPanel: React.FC<{ enquiry: Enquiry; onClose: () => void }> = ({ enquiry: e, onClose }) => {
  const { changed } = useStaff();
  const { toast } = useFeedback();
  const [status, setStatus] = useState(e.status);
  const [notes, setNotes] = useState(e.staff_notes || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = status !== e.status || notes !== (e.staff_notes || '');
  const save = async (next: { status: Enquiry['status']; staff_notes: string }) => {
    setBusy(true);
    setError(null);
    try {
      await api.staffUpdateEnquiry(String(e.id), next);
      changed();
      toast('Enquiry updated.');
      onClose();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  return (
    <Dialog side title={e.reference_code || 'Enquiry'} onClose={onClose} dirty={dirty} footer={<Button busy={busy} disabled={!dirty} onClick={() => save({ status, staff_notes: notes })}>Save</Button>}>
      <div className="space-y-6">
        <section>
          <p className="text-lg font-semibold">{e.full_name}</p>
          {e.business_name && <p className="text-sm text-brand-muted">{e.business_name}</p>}
          <div className="mt-3 flex flex-wrap gap-2 text-sm">
            <a className="inline-flex min-h-10 items-center gap-2 break-all rounded-lg border border-line px-3 hover:bg-brand-mint" href={`mailto:${e.email}?subject=${encodeURIComponent(`Your Daily Drop enquiry ${e.reference_code || ''}`.trim())}`}><Mail className="h-4 w-4 shrink-0" aria-hidden /> {e.email}</a>
            {e.phone && <a className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line px-3 hover:bg-brand-mint" href={`tel:${e.phone.replace(/[^+\d]/g, '')}`}><Phone className="h-4 w-4" aria-hidden /> {e.phone}</a>}
          </div>
        </section>
        <section><h3 className="mb-1 font-semibold">Message</h3><p className="whitespace-pre-wrap text-sm">{e.message}</p></section>
        <Details items={[['About', e.business_type || e.rental_type], ['Preferred date', e.preferred_date], ['Estimated hours', e.estimated_hours], ['Received', formatDateTime(e.created_at)], ['Last handled', e.handled_by ? `${e.handled_by}, ${formatDateTime(e.handled_at)}` : '']]} />
        <SelectField label="Status" value={status} onChange={(v) => setStatus(v as Enquiry['status'])} options={Object.entries(STATUS).map(([value, s]) => ({ value, label: s.label }))} hint="Replies are sent from your own email. Record the outcome here." />
        <TextArea label="Staff notes" optional value={notes} onChange={setNotes} maxLength={2000} />
        {error && <Alert tone="error">{error}</Alert>}
      </div>
    </Dialog>
  );
};
