'use client';

import { useRef, useState, type FormEvent } from 'react';
import { reviewLinkCreateBodySchema } from '@pindrop/shared';
import { ApiRequestError, createReviewLink } from '@/lib/api';
import { reviewLinkDate } from '@/lib/reviewLink';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { Field } from './Field';

export function ReviewLinkDialog({ projectId, onClose, onCreated }: { projectId: string; onClose: () => void; onCreated: () => void }) {
  const [label, setLabel] = useState('');
  const [days, setDays] = useState('14');
  const [labelError, setLabelError] = useState('');
  const [daysError, setDaysError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reviewUrl, setReviewUrl] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [copyState, setCopyState] = useState('');
  const urlRef = useRef<HTMLTextAreaElement>(null);
  const close = () => { if (!busy) { setReviewUrl(''); setCopyState(''); onClose(); } };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLabelError(''); setDaysError(''); setError('');
    const parsed = reviewLinkCreateBodySchema.safeParse({ label, expiresInDays: Number(days) });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === 'label') setLabelError('Enter a label of 1–80 characters.');
        if (issue.path[0] === 'expiresInDays') setDaysError('Choose an expiry from 1 to 30 days.');
      }
      return;
    }
    setBusy(true);
    try {
      const result = await createReviewLink(projectId, parsed.data);
      setReviewUrl(result.reviewUrl);
      setExpiresAt(result.link.expiresAt);
      onCreated();
    } catch (failure) {
      if (failure instanceof ApiRequestError && failure.code === 'unauthenticated') {
        window.location.assign(`/login?next=${encodeURIComponent(`/projects/${projectId}`)}`);
        return;
      }
      if (failure instanceof ApiRequestError && failure.code === 'conflict') setError('This project is archived or already has 20 active links. Restore it or revoke a link before trying again.');
      else if (failure instanceof ApiRequestError && failure.code === 'rate_limited') setError('Too many changes. Wait a minute, then try again.');
      else setError('Could not create the review link. Try again.');
    } finally { setBusy(false); }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(reviewUrl);
      setCopyState('Review link copied.');
    } catch {
      setCopyState('Clipboard access is unavailable. Select and copy the link below.');
      urlRef.current?.focus(); urlRef.current?.select();
    }
  };

  return <Dialog open title={reviewUrl ? 'Review link created' : 'Create review link'} onClose={close}>
    {reviewUrl ? <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
      <p className="leading-7">Share this link with the reviewer. It expires {reviewLinkDate(expiresAt)}.</p>
      <p className="text-sm leading-6 text-muted">This URL contains a bearer token. It is shown only now and cannot be retrieved later. Copy it before closing.</p>
      <textarea ref={urlRef} className="pd-field-control min-h-24 break-all font-mono text-xs" aria-label="New review URL" readOnly value={reviewUrl} onFocus={(event) => event.currentTarget.select()} />
      <div className="flex flex-wrap gap-3"><Button onClick={() => void copy()}>Copy review link</Button><Button variant="secondary" onClick={close}>Done</Button></div>
      <p role="status" aria-live="polite" className="text-sm">{copyState}</p>
    </div> : <form className="grid gap-5" onSubmit={submit} noValidate>
      <p className="text-sm leading-6 text-muted">Anyone holding this link can review the project until it expires or is revoked. Share it only with intended reviewers.</p>
      <Field label="Link label" required error={labelError} hint="Use a name that helps you identify the reviewer or review round." controlProps={{ name: 'label', maxLength: 80, value: label, onChange: (event) => setLabel(event.target.value), placeholder: 'Client review round 1' }} />
      <Field label="Expires in days" required error={daysError} controlProps={{ name: 'expiresInDays', type: 'number', min: 1, max: 30, step: 1, value: days, onChange: (event) => setDays(event.target.value) }} />
      {error && <p className="pd-field-error" role="alert">{error}</p>}
      <div className="flex flex-wrap gap-3"><Button type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create review link'}</Button><Button variant="secondary" disabled={busy} onClick={close}>Cancel</Button></div>
    </form>}
  </Dialog>;
}
