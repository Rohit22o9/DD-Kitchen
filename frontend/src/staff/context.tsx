import { createContext, useContext } from 'react';
import type { KitchenConfig, Permission, User } from '../types';

export interface StaffContextValue {
  user: User;
  isSuper: boolean;
  can: (p: Permission) => boolean;
  config: KitchenConfig | null;
  setConfig: (c: KitchenConfig) => void;
  /** Changes whenever a booking, payment or enquiry is changed, so open lists reload. */
  version: number;
  changed: () => void;
}
export const StaffContext = createContext<StaffContextValue | null>(null);
export const useStaff = () => {
  const ctx = useContext(StaffContext);
  if (!ctx) throw new Error('StaffContext is missing');
  return ctx;
};
