import React, { useState } from 'react';
import { SecuritySettings } from '../components/account/SecuritySettings';
import { PageHeader } from '../ui';
import { useStaff } from './context';

export const StaffAccount: React.FC = () => {
  const { user } = useStaff();
  const [me, setMe] = useState(user);
  return (
    <>
      <PageHeader title="Your account" text={`${me.full_name}, ${me.email}`} />
      <div className="space-y-5"><SecuritySettings scope="staff" user={me} onUser={setMe} onSignedOut={() => window.dispatchEvent(new CustomEvent('dd:auth-expired', { detail: { scope: 'staff' } }))} /></div>
    </>
  );
};
