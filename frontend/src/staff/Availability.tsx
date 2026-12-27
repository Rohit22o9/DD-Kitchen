import React, { useState } from 'react';
import { addDaysToDate, api, formatDisplayDate, formatDisplayTime, perthToday } from '../services/api';
import type { BlockedSlot } from '../types';
import { startTimes } from '../lib/booking';
import { useLoad } from '../lib/useLoad';
import { Alert, Button, Card, Checkbox, DataTable, Empty, errorText, Loaded, PageHeader, SelectField, TextField, useFeedback } from '../ui';
import { useStaff } from './context';

/** Close the kitchen for maintenance, cleaning or private use. */
export const Availability: React.FC = () => {
  const { version, changed } = useStaff();
  const { confirm, toast } = useFeedback();
  const state = useLoad(() => api.staffBlocks(), [version]);
  const [date, setDate] = useState(addDaysToDate(perthToday(), 1));
  const [allDay, setAllDay] = useState(true);
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('12:00');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const times = startTimes(null);
  const option = (t: string) => ({ value: t, label: formatDisplayTime(t) });

  const remove = (b: BlockedSlot) =>
    confirm({
      title: 'Reopen this time?',
      body: `${formatDisplayDate(b.block_date)}, ${formatDisplayTime(b.start_time)} to ${formatDisplayTime(b.end_time)} becomes available to book.`,
      confirm: 'Reopen',
      run: async () => {
        await api.staffDeleteBlock(String(b.id));
        changed();
      },
      done: 'Time reopened.',
    });

  return (
    <>
      <PageHeader title="Closed times" text="Close the kitchen for cleaning, maintenance or private use. Nobody can book a closed time." />
      <div className="grid gap-5 lg:grid-cols-[2fr_3fr]">
        <Card title="Close a time" className="self-start">
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError(null);
              try {
                await api.staffCreateBlock({ block_date: date, start_time: allDay ? '00:00' : start, end_time: allDay ? '24:00' : end, reason: reason || undefined });
                setReason('');
                changed();
                toast('Kitchen closed for that time.');
              } catch (err) {
                setError(errorText(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            <TextField label="Date" type="date" required min={perthToday()} value={date} onChange={setDate} />
            <Checkbox checked={allDay} onChange={setAllDay}>All day</Checkbox>
            {!allDay && (
              <div className="grid grid-cols-2 gap-3">
                <SelectField label="From" value={start} onChange={setStart} options={times.map(option)} />
                <SelectField label="To" value={end} onChange={setEnd} options={[...times.slice(1), '24:00'].map(option)} />
              </div>
            )}
            <TextField label="Reason" optional value={reason} onChange={setReason} maxLength={300} placeholder="Deep clean" hint="Only staff can see this." />
            {error && <Alert tone="error">{error}</Alert>}
            <Button type="submit" busy={busy}>Close this time</Button>
          </form>
        </Card>
        <Card title="Closed times" flush className="self-start">
          <Loaded state={state}>
            {(all) => {
              const today = perthToday();
              const list = all.filter((b) => b.block_date >= today);
              return list.length ? (
                <DataTable<BlockedSlot>
                  caption="Upcoming closed times"
                  rows={list}
                  rowKey={(b) => String(b.id)}
                  columns={[
                    { header: 'Date', cell: (b) => <span className="font-semibold">{formatDisplayDate(b.block_date)}</span> },
                    { header: 'Time', cell: (b) => (b.start_time === '00:00' && b.end_time === '24:00' ? 'All day' : `${formatDisplayTime(b.start_time)} to ${formatDisplayTime(b.end_time)}`) },
                    { header: 'Reason', cell: (b) => b.reason || '—' },
                    { header: '', right: true, cell: (b) => <Button size="sm" variant="secondary" onClick={() => remove(b)}>Reopen</Button> },
                  ]}
                />
              ) : (
                <Empty title="No closed times coming up">The kitchen can be booked at any time within opening hours.</Empty>
              );
            }}
          </Loaded>
        </Card>
      </div>
    </>
  );
};
