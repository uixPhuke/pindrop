'use client';

import { useEffect, useState, type FormEvent } from 'react';
import type { DeviceClass, PinStatus } from '@pindrop/shared';
import { Button } from './Button';

export interface FeedbackFilterValue { status?: PinStatus | undefined; pagePath?: string | undefined; device?: DeviceClass | undefined }

export function FeedbackFilters({ value, onChange }: { value: FeedbackFilterValue; onChange: (next: FeedbackFilterValue) => void }) {
  const [draft, setDraft] = useState(value.pagePath ?? '');
  const [error, setError] = useState('');
  useEffect(() => { setDraft(value.pagePath ?? ''); }, [value.pagePath]);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const path = draft.trim();
    if (path && (!path.startsWith('/') || /[?#]/.test(path) || path.length > 2048)) { setError('Use a path prefix starting with /, without a query or fragment.'); return; }
    setError(''); onChange({ ...value, pagePath: path || undefined });
  };
  const clear = () => { setDraft(''); setError(''); onChange({}); };
  return <div className="grid gap-4 rounded-lg border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_2fr_auto] lg:items-end">
    <div className="pd-field"><label className="pd-field-label" htmlFor="feedback-status">Status</label><select className="pd-field-control" id="feedback-status" value={value.status ?? ''} onChange={(event) => onChange({ ...value, status: event.target.value as PinStatus || undefined })}><option value="">All statuses</option><option value="open">Open</option><option value="in_progress">In Progress</option><option value="resolved">Resolved</option></select></div>
    <div className="pd-field"><label className="pd-field-label" htmlFor="feedback-device">Device</label><select className="pd-field-control" id="feedback-device" value={value.device ?? ''} onChange={(event) => onChange({ ...value, device: event.target.value as DeviceClass || undefined })}><option value="">All devices</option><option value="desktop">Desktop</option><option value="tablet">Tablet</option><option value="mobile">Mobile</option><option value="unknown">Unknown</option></select></div>
    <form className="pd-field min-w-0" onSubmit={submit}><label className="pd-field-label" htmlFor="feedback-path">Page path prefix</label><div className="flex min-w-0 flex-wrap gap-2"><input className="pd-field-control min-w-0 flex-1" id="feedback-path" value={draft} placeholder="/pricing" aria-invalid={Boolean(error)} aria-describedby={error ? 'feedback-path-error' : undefined} onChange={(event) => setDraft(event.target.value)} /><Button variant="secondary" type="submit">Apply path</Button></div>{error && <p className="pd-field-error" id="feedback-path-error" role="alert">{error}</p>}</form>
    <Button variant="ghost" onClick={clear}>Clear filters</Button>
  </div>;
}
