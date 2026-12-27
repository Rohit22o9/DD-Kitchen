import { useSyncExternalStore } from 'react';

/**
 * Hash routing: "#admin/bookings?ref=DD-1" -> { segments: ['admin','bookings'], params }.
 * Hashes work on any static host without rewrite rules, and emails link to them.
 */
export interface Route {
  segments: string[];
  params: URLSearchParams;
}

export const parseHash = (hash: string): Route => {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  return { segments: path.split('/').filter(Boolean), params: new URLSearchParams(query) };
};

const subscribe = (fn: () => void) => {
  window.addEventListener('hashchange', fn);
  return () => window.removeEventListener('hashchange', fn);
};

export const useRoute = (): Route => parseHash(useSyncExternalStore(subscribe, () => window.location.hash));

export const go = (hash: string, { replace = false } = {}) => {
  const url = `${window.location.pathname}${window.location.search}${hash ? `#${hash}` : ''}`;
  if (replace) history.replaceState(null, '', url);
  else history.pushState(null, '', url);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
};
