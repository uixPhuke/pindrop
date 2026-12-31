'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ApiRequestError, logout } from '@/lib/api';
import { Button } from './Button';

export function OwnerMenu({ email }: { email: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const signOut = async () => {
    setBusy(true); setError('');
    try {
      await logout();
      router.replace('/login');
      router.refresh();
    } catch (failure) {
      if (failure instanceof ApiRequestError && failure.code === 'unauthenticated') {
        router.replace('/login'); router.refresh(); return;
      }
      setError('Could not sign out. Try again.');
    } finally { setBusy(false); }
  };
  return <details className="owner-menu">
    <summary className="owner-menu-trigger">Account</summary>
    <div className="grid gap-3 pt-3">
      <span className="break-all text-sm text-muted">{email}</span>
      <Button variant="secondary" onClick={signOut} disabled={busy}>{busy ? 'Signing out…' : 'Sign out'}</Button>
      {error && <p className="pd-field-error" role="alert">{error}</p>}
    </div>
  </details>;
}
