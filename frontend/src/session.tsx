import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './services/api';
import type { KitchenConfig, User } from './types';
import { AuthDialog, type AuthMode } from './site/AuthDialog';

interface Session {
  user: User | null;
  setUser: (u: User | null) => void;
  config: KitchenConfig | null;
  setConfig: (c: KitchenConfig) => void;
  configError: boolean;
  reloadConfig: () => void;
  /** Opens sign in or sign up. `reason` tells the customer why; `then` runs once they are in. */
  openAuth: (mode: AuthMode, options?: { reason?: string; then?: () => void }) => void;
}
const SessionContext = createContext<Session | null>(null);
export const useSession = () => {
  const s = useContext(SessionContext);
  if (!s) throw new Error('SessionProvider is missing');
  return s;
};

export const SessionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => api.getCurrentUser());
  const [config, setConfig] = useState<KitchenConfig | null>(null);
  const [configError, setConfigError] = useState(false);
  const [auth, setAuth] = useState<{ mode: AuthMode; reason?: string; then?: () => void } | null>(null);

  const reloadConfig = useCallback(() => {
    setConfigError(false);
    api.getConfig().then(setConfig).catch(() => setConfigError(true));
  }, []);

  useEffect(() => {
    reloadConfig();
    if (api.getUserToken()) void api.refreshCurrentUser().then(setUser);
    const expired = (e: Event) => {
      if ((e as CustomEvent).detail?.scope === 'user') setUser(null);
    };
    window.addEventListener('dd:auth-expired', expired);
    return () => window.removeEventListener('dd:auth-expired', expired);
  }, [reloadConfig]);

  const openAuth = useCallback<Session['openAuth']>((mode, options) => setAuth({ mode, ...options }), []);
  const value = useMemo(() => ({ user, setUser, config, setConfig, configError, reloadConfig, openAuth }), [user, config, configError, reloadConfig, openAuth]);
  return (
    <SessionContext.Provider value={value}>
      {children}
      {auth && (
        <AuthDialog
          mode={auth.mode}
          reason={auth.reason}
          config={config}
          onClose={() => setAuth(null)}
          onDone={(u) => {
            setUser(u);
            setAuth(null);
            auth.then?.();
          }}
        />
      )}
    </SessionContext.Provider>
  );
};
