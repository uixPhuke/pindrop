'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { loginBodySchema, registerBodySchema } from '@pindrop/shared';
import { ApiRequestError, login, register } from '@/lib/api';
import { safeReturnTo } from '@/lib/returnTo';
import { Button } from './Button';
import { Field } from './Field';

export function AuthForm({ mode, next, registrationOpen = true }: { mode: 'login' | 'register'; next?: string; registrationOpen?: boolean | null }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [formError, setFormError] = useState('');
  const [closed, setClosed] = useState(registrationOpen === false);
  const [busy, setBusy] = useState(false);
  const isRegister = mode === 'register';
  const returnTo = safeReturnTo(next);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEmailError(''); setPasswordError(''); setFormError('');
    const parsed = (isRegister ? registerBodySchema : loginBodySchema).safeParse({ email, password });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === 'email') setEmailError('Enter a valid email address.');
        if (issue.path[0] === 'password') setPasswordError(isRegister ? 'Use 12 to 128 characters.' : 'Enter your password.');
      }
      return;
    }
    setBusy(true);
    try {
      if (isRegister) await register({ email, password });
      else await login({ email, password });
      window.location.assign(returnTo);
    } catch (failure) {
      if (failure instanceof ApiRequestError) {
        if (failure.code === 'registration_closed') { setClosed(true); return; }
        if (failure.code === 'unauthenticated') { setFormError('Invalid email or password.'); return; }
        if (failure.code === 'rate_limited') { setFormError('Too many attempts. Wait a few minutes, then try again.'); return; }
        setFormError(failure.code === 'network_error' ? failure.message : 'Could not complete the request. Try again.');
      } else setFormError('Could not complete the request. Try again.');
    } finally { setBusy(false); }
  }

  return <main className="auth-frame">
    <div className="auth-card">
      <div className="mb-8 flex items-center gap-3"><span className="brand-mark" aria-hidden="true">P</span><span className="text-lg font-bold">PinDrop</span></div>
      {closed ? <>
        <h1 className="text-2xl font-semibold">Registration is closed</h1>
        <p className="mt-3 leading-7 text-muted">This installation already has an owner. Sign in to continue.</p>
        <Link className="mt-5 inline-flex min-h-10 items-center font-semibold text-accent underline" href={`/login?next=${encodeURIComponent(returnTo)}`}>Go to sign in</Link>
      </> : registrationOpen === null ? <>
        <h1 className="text-2xl font-semibold">Registration is unavailable</h1>
        <p className="mt-3 leading-7 text-muted">The API could not confirm whether this installation has an owner. Check the API connection and reload this page.</p>
      </> : <>
        <h1 className="text-2xl font-semibold">{isRegister ? 'Create owner account' : 'Sign in'}</h1>
        <p className="mt-2 leading-7 text-muted">{isRegister ? 'Set up the single owner account for this installation.' : 'Manage your projects and feedback.'}</p>
        <form className="mt-7 grid gap-5" onSubmit={submit} noValidate>
          <Field label="Email" required error={emailError} controlProps={{ type: 'email', name: 'email', autoComplete: 'email', value: email, onChange: (event) => setEmail(event.target.value) }} />
          <Field label="Password" required error={passwordError} {...(isRegister ? { hint: 'Use 12 to 128 characters.' } : {})} controlProps={{ type: 'password', name: 'password', autoComplete: isRegister ? 'new-password' : 'current-password', value: password, onChange: (event) => setPassword(event.target.value) }} />
          {formError && <p className="pd-field-error" role="alert">{formError}</p>}
          <Button type="submit" disabled={busy}>{busy ? 'Please wait…' : isRegister ? 'Create account' : 'Sign in'}</Button>
        </form>
        {isRegister ? <p className="mt-6 text-sm text-muted">Already set up? <Link className="font-semibold text-accent underline" href={`/login?next=${encodeURIComponent(returnTo)}`}>Sign in</Link></p> : <p className="mt-6 text-sm text-muted">First installation? <Link className="font-semibold text-accent underline" href="/register">Create owner account</Link><br />Forgot your password? Ask the self-hosting operator to restore access.</p>}
      </>}
    </div>
  </main>;
}
