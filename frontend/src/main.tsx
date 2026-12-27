import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { buttonClass } from './ui';

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('The page failed to display:', error, info.componentStack);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="flex min-h-screen items-center justify-center p-6">
        <div role="alert" className="max-w-md rounded-xl border border-line bg-white p-6 text-center shadow-card">
          <h1 className="text-xl font-bold">Something went wrong on this page</h1>
          <p className="mt-2 text-sm text-brand-muted">Reload to try again. If it keeps happening, email hello@dailydrop.today.</p>
          <button type="button" className={buttonClass('primary', 'md', 'mt-5')} onClick={() => window.location.reload()}>Reload page</button>
        </div>
      </main>
    );
  }
}

// After a new release, an open page may ask for a file that no longer exists. Reload once to get the new version.
window.addEventListener('vite:preloadError', (e) => {
  try {
    const last = Number(sessionStorage.getItem('dd_reloaded') || 0);
    if (Date.now() - last < 60000) return;
    sessionStorage.setItem('dd_reloaded', String(Date.now()));
    e.preventDefault();
    window.location.reload();
  } catch {
    /* no storage: the error page offers a reload */
  }
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
