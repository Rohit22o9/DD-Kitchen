import { createContext, useContext } from 'react';
import type { Booking, Invoice, StorageBooking } from '../types';

export interface CustomerData {
  bookings: Booking[];
  storage: StorageBooking[];
  invoices: Invoice[];
}
interface CustomerState {
  data: CustomerData | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
}
export const CustomerContext = createContext<CustomerState | null>(null);
export const useCustomer = () => {
  const c = useContext(CustomerContext);
  if (!c) throw new Error('CustomerContext is missing');
  return c;
};

/** Upcoming first (soonest at the top), then past (latest at the top). */
export const splitByDate = <T extends { status: string }>(items: T[], start: (t: T) => string) => {
  const live = items.filter((i) => ['pending', 'approved', 'confirmed'].includes(i.status)).sort((a, b) => start(a).localeCompare(start(b)));
  const past = items.filter((i) => !live.includes(i)).sort((a, b) => start(b).localeCompare(start(a)));
  return { live, past };
};
