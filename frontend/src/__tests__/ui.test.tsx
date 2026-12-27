import React from 'react';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Dialog, errorText, FeedbackProvider, TextField, useFeedback } from '../ui';
import { ApiError } from '../services/api';

beforeAll(() => {
  // jsdom has the <dialog> element but not its methods.
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  HTMLElement.prototype.showPopover ||= () => {};
  HTMLElement.prototype.hidePopover ||= () => {};
});
afterEach(cleanup);

test('validation problems from the server read as plain sentences', () => {
  const err = new ApiError(400, 'Validation failed', [{ field: 'phone', message: 'Enter a phone number.' }, { field: 'x', message: 'Enter a phone number.' }]);
  expect(errorText(err)).toBe('Enter a phone number.');
  expect(errorText(new Error('No connection'))).toBe('No connection');
  expect(errorText('?')).toMatch(/went wrong/);
});

test('fields tie their label, hint and error together for screen readers', () => {
  render(<TextField label="Phone" hint="Include the area code" error="Too short" value="" onChange={() => {}} />);
  const input = screen.getByLabelText('Phone');
  expect(input.getAttribute('aria-invalid')).toBe('true');
  const described = (input.getAttribute('aria-describedby') || '').split(' ').map((id) => document.getElementById(id)?.textContent).join(' ');
  expect(described).toContain('Too short');
});

test('a form with typing in it asks before it is thrown away', () => {
  const onClose = vi.fn();
  render(<Dialog title="New booking" dirty onClose={onClose}>text</Dialog>);
  fireEvent.click(screen.getByRole('button', { name: /close/i }));
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Discard' })).toBeTruthy();
});

const Ask: React.FC<{ run: () => Promise<void> }> = ({ run }) => {
  const { confirm } = useFeedback();
  return <button onClick={() => confirm({ title: 'Cancel booking?', confirm: 'Yes, cancel', run, done: 'Cancelled.' })}>open</button>;
};
test('a failed confirmation stays open with the reason; success closes it and says so', async () => {
  const run = vi.fn().mockRejectedValueOnce(new Error('Already paid')).mockResolvedValueOnce(undefined);
  render(<FeedbackProvider><Ask run={run} /></FeedbackProvider>);
  fireEvent.click(screen.getByText('open'));
  fireEvent.click(screen.getByRole('button', { name: 'Yes, cancel' }));
  expect(await screen.findByText('Already paid')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Yes, cancel' }));
  expect(await screen.findByText('Cancelled.')).toBeTruthy();
  await waitFor(() => expect(screen.queryByText('Cancel booking?')).toBeNull());
});

test('leaving the page drops an open question', () => {
  const run = vi.fn();
  render(<FeedbackProvider><Ask run={run} /></FeedbackProvider>);
  fireEvent.click(screen.getByText('open'));
  expect(screen.getByText('Cancel booking?')).toBeTruthy();
  fireEvent(window, new HashChangeEvent('hashchange'));
  expect(screen.queryByText('Cancel booking?')).toBeNull();
  expect(run).not.toHaveBeenCalled();
});
