import React, { useState } from 'react';
import { CheckCircle2, CircleDashed, TriangleAlert } from 'lucide-react';
import { api, formatDateTime } from '../services/api';
import { useLoad } from '../lib/useLoad';
import { Badge, Button, Card, DataTable, Details, errorText, Loaded, PageHeader, useFeedback } from '../ui';

const uptime = (s: number) => (s < 3600 ? `${Math.max(1, Math.round(s / 60))} min` : s < 172800 ? `${Math.round(s / 3600)} hours` : `${Math.round(s / 86400)} days`);

export const SystemPage: React.FC = () => {
  const { toast } = useFeedback();
  const [retrying, setRetrying] = useState<string | null>(null);
  const state = useLoad(() => api.system(), []);
  const retry = async (id?: string) => {
    setRetrying(id || 'all');
    try {
      const r = await api.retryOutbox(id);
      toast(`${r.retried} message${r.retried === 1 ? '' : 's'} queued again.`);
      await state.reload();
    } catch (err) {
      toast(errorText(err), 'error');
    } finally {
      setRetrying(null);
    }
  };
  return (
    <>
      <PageHeader title="System" text="Whether the services this website depends on are set up and working." actions={<Button variant="secondary" onClick={state.reload} busy={state.loading}>Check again</Button>} />
      <Loaded state={state} rows={8}>
        {(s) => (
          <div className="grid gap-5 lg:grid-cols-2">
            <Card title="Set-up" flush>
              <ul className="divide-y divide-line">
                {s.checks.map((c) => (
                  <li key={c.key} className="flex gap-3 px-4 py-3 text-sm sm:px-5">
                    {c.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-700" aria-hidden /> : c.optional ? <CircleDashed className="mt-0.5 h-4 w-4 shrink-0 text-brand-muted" aria-hidden /> : <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden />}
                    <span><span className="block font-medium">{c.label}<span className="sr-only">: {c.ok ? 'working' : c.optional ? 'off' : 'needs attention'}</span></span><span className="text-brand-muted">{c.detail}</span></span>
                  </li>
                ))}
              </ul>
            </Card>
            <div className="space-y-5">
              <Card title="Server">
                <Details items={[['Database', <Badge key="d" tone={s.database === 'up' ? 'green' : 'red'}>{s.database === 'up' ? 'Connected' : 'Down'}</Badge>], ['Environment', s.environment], ['Running for', uptime(s.uptime_seconds)]]} />
              </Card>
              <Card title="Emails and sync">
                <Details items={[['Waiting to send', s.outbox.pending], ['Oldest waiting', s.outbox.oldest_pending_at ? formatDateTime(s.outbox.oldest_pending_at) : ''], ['Failed', s.outbox.failed], ['Sent in the last 30 days', s.outbox.delivered_last_30_days]]} />
              </Card>
            </div>
            {s.outbox.failed_jobs.length > 0 && (
              <Card title="Failed messages" flush className="lg:col-span-2" action={<Button size="sm" busy={retrying === 'all'} onClick={() => retry()}>Try all again</Button>}>
                <DataTable
                  caption="Failed messages"
                  rows={s.outbox.failed_jobs}
                  rowKey={(j) => j.id}
                  columns={[
                    { header: 'Message', cell: (j) => <span className="font-medium">{(j.template || j.type).replace(/_/g, ' ')}</span> },
                    { header: 'To', cell: (j) => j.to || '—' },
                    { header: 'Problem', cell: (j) => <span className="break-words">{j.error}</span> },
                    { header: 'Failed', cell: (j) => formatDateTime(j.failed_at) },
                    { header: '', right: true, cell: (j) => (j.can_retry ? <Button size="sm" variant="secondary" busy={retrying === j.id} onClick={() => retry(j.id)}>Try again</Button> : <span className="text-xs text-brand-muted">Too old to resend</span>) },
                  ]}
                />
              </Card>
            )}
          </div>
        )}
      </Loaded>
    </>
  );
};
