import React, { Suspense, useCallback } from 'react';
import { useRoute } from './lib/route';
import type { User } from './types';
import { SessionProvider, useSession } from './session';
import { FeedbackProvider, Loading } from './ui';
import { Site } from './site/Site';
import { LegalPage } from './site/Legal';
import { AccountLinks } from './components/account/AccountLinks';

// The portals load on demand, so visitors to the website never download the staff screens.
const StaffApp = React.lazy(() => import('./staff/StaffApp').then((m) => ({ default: m.StaffApp })));
const CustomerApp = React.lazy(() => import('./customer/CustomerApp').then((m) => ({ default: m.CustomerApp })));

const Routes: React.FC = () => {
  const { segments } = useRoute();
  const { setUser, config, setConfig } = useSession();
  const signedIn = useCallback((u: User) => setUser(u), [setUser]);
  const area = segments[0];
  return (
    <>
      <Suspense fallback={<div className="mx-auto max-w-3xl pt-24"><Loading /></div>}>
        {area === 'admin' || area === 'superadmin' ? <StaffApp config={config} onConfig={setConfig} /> : area === 'customer' ? <CustomerApp /> : area === 'terms' || area === 'privacy' ? <LegalPage page={area} /> : <Site />}
      </Suspense>
      <AccountLinks onSignedIn={signedIn} />
    </>
  );
};

export default function App() {
  return (
    <FeedbackProvider>
      <SessionProvider>
        <Routes />
      </SessionProvider>
    </FeedbackProvider>
  );
}
