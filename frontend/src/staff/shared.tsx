import React, { useId, useState } from 'react';
import { formatMoney } from '../services/api';
import { Alert, Button, Dialog, errorText, SelectField, TextField, useFeedback } from '../ui';
import { useStaff } from './context';

/** Whether the customer will hear about a change, said honestly. Plain text, so it also works in a confirmation. */
export const useEmailNote = (): string => {
  const { config } = useStaff();
  return config?.email_enabled ? 'The customer will be emailed.' : 'Email is not set up, so please tell the customer yourself.';
};

export const PAYMENT_METHODS = ['Bank transfer / PayID', 'Cash', 'Card (EFTPOS)', 'Other'];

export const PaymentDialog: React.FC<{ title: string; amount: number; bond?: number; claimedReference?: string; onClose: () => void; save: (p: { payment_method: string; payment_reference: string }) => Promise<unknown> }> = ({ title, amount, bond, claimedReference, onClose, save }) => {
  const { toast } = useFeedback();
  const [method, setMethod] = useState(PAYMENT_METHODS[0]);
  const [reference, setReference] = useState(claimedReference || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const formId = useId();
  const emailNote = useEmailNote();
  return (
    <Dialog
      title={title}
      size="sm"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Go back</Button>
          <Button type="submit" form={formId} busy={busy}>Record {formatMoney(amount)}</Button>
        </>
      }
    >
      <form
        id={formId}
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await save({ payment_method: method, payment_reference: reference.trim() });
            toast('Payment recorded.');
            onClose();
          } catch (err) {
            setError(errorText(err));
            setBusy(false);
          }
        }}
      >
        <p className="text-sm text-brand-muted">
          Check that <strong className="text-brand-dark">{formatMoney(amount)}</strong> has arrived{bond ? ` (including the ${formatMoney(bond)} bond)` : ''}. {emailNote}
        </p>
        <SelectField label="How it was paid" value={method} onChange={setMethod} options={PAYMENT_METHODS.map((m) => ({ value: m, label: m }))} />
        <TextField label="Payment reference" optional value={reference} onChange={setReference} maxLength={120} hint="As it appears on the bank statement." />
        {error && <Alert tone="error">{error}</Alert>}
      </form>
    </Dialog>
  );
};

export { SlotPicker, type Slot } from '../components/SlotPicker';

export { copyText } from '../lib/copy';
