'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ownerReplyBodySchema, type PinStatus, type PinView, type ReplyView } from '@pindrop/shared';
import { ApiRequestError, createOwnerReply, getPinDetail, updatePinStatus } from '@/lib/api';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { StatusBadge } from './StatusBadge';

export function PinDetailPanel({ projectId, pinId, onClose, onChanged }: { projectId: string; pinId: string; onClose: () => void; onChanged: (pin: PinView) => void }) {
  const [pin, setPin] = useState<PinView | null>(null);
  const [replies, setReplies] = useState<ReplyView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [body, setBody] = useState('');
  const [bodyError, setBodyError] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const returnPath = `/projects/${projectId}/feedback`;
  const expired = (failure: unknown) => {
    if (!(failure instanceof ApiRequestError) || failure.code !== 'unauthenticated') return false;
    window.location.assign(`/login?next=${encodeURIComponent(returnPath)}`);
    return true;
  };

  useEffect(() => {
    let active = true;
    getPinDetail(projectId, pinId).then((result) => {
      if (!active) return;
      setPin(result.pin); setReplies(result.replies); setLoading(false); setError('');
    }).catch((failure: unknown) => {
      if (!active || expired(failure)) return;
      setError('Could not load this pin. Try again.'); setLoading(false);
    });
    return () => { active = false; };
  }, [projectId, pinId, version]);

  const changeStatus = async (status: PinStatus) => {
    if (!pin || status === pin.status) return;
    setStatusBusy(true); setActionError('');
    try {
      const result = await updatePinStatus(projectId, pinId, status);
      setPin(result.pin); onChanged(result.pin);
    } catch (failure) {
      if (!expired(failure)) setActionError('Could not change the status. Try again.');
    } finally { setStatusBusy(false); }
  };
  const reply = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBodyError(''); setActionError('');
    const parsed = ownerReplyBodySchema.safeParse({ body });
    if (!parsed.success) { setBodyError('Enter a reply of 1–3000 characters.'); return; }
    setBusy(true);
    try {
      const result = await createOwnerReply(projectId, pinId, parsed.data.body);
      setReplies((current) => [...current, result.reply]);
      setBody('');
      if (pin) { const updated = { ...pin, replyCount: pin.replyCount + 1 }; setPin(updated); onChanged(updated); }
    } catch (failure) {
      if (!expired(failure)) setActionError('Could not send the reply. Try again.');
    } finally { setBusy(false); }
  };

  return <Dialog open side title="Pin detail" onClose={onClose}>
    {loading && <p role="status">Loading pin…</p>}
    {error && <div role="alert" className="flex flex-wrap items-center gap-3"><p className="pd-field-error">{error}</p><Button variant="secondary" onClick={() => { setLoading(true); setError(''); setVersion((value) => value + 1); }}>Retry</Button></div>}
    {pin && <div className="grid min-w-0 gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><StatusBadge status={pin.status} /><span className="text-sm text-muted">{pin.createdAt.slice(0, 16).replace('T', ' ')} UTC</span></div>
      <div className="flex flex-wrap gap-2 text-xs" aria-label="Technical summary"><span className="rounded-full border border-line bg-canvas px-3 py-1">{pin.context.device}</span><span className="rounded-full border border-line bg-canvas px-3 py-1">{pin.context.browser}</span><span className="rounded-full border border-line bg-canvas px-3 py-1">{pin.context.viewport.width} × {pin.context.viewport.height}</span>{!pin.anchor.selector && <span className="rounded-full border border-line bg-canvas px-3 py-1">Approximate anchor</span>}</div>
      <div className="pd-field"><label className="pd-field-label" htmlFor="pin-status">Status</label><select className="pd-field-control" id="pin-status" value={pin.status} disabled={statusBusy} onChange={(event) => void changeStatus(event.target.value as PinStatus)}><option value="open">Open</option><option value="in_progress">In Progress</option><option value="resolved">Resolved</option></select></div>
      <section><h3 className="font-semibold">Thread</h3><ol className="mt-3 grid gap-3">{replies.map((message) => <li className="min-w-0 rounded-lg border border-line bg-canvas p-4" key={message.id}><div className="flex flex-wrap justify-between gap-2 text-xs text-muted"><span>{message.author.displayName} · {message.author.kind}</span><time dateTime={message.createdAt}>{message.createdAt.slice(0, 16).replace('T', ' ')} UTC</time></div><p className="mt-2 break-words whitespace-pre-wrap">{message.body}</p></li>)}</ol></section>
      <form className="pd-field" onSubmit={reply}><label className="pd-field-label" htmlFor="pin-reply">Reply</label><textarea className="pd-field-control min-h-28" id="pin-reply" maxLength={3000} value={body} onChange={(event) => setBody(event.target.value)} aria-invalid={Boolean(bodyError)} aria-describedby={bodyError ? 'pin-reply-error' : undefined} />{bodyError && <p className="pd-field-error" role="alert" id="pin-reply-error">{bodyError}</p>}<Button type="submit" disabled={busy} className="justify-self-start">{busy ? 'Sending…' : 'Send reply'}</Button></form>
      {actionError && <p className="pd-field-error" role="alert">{actionError}</p>}
      <details className="min-w-0 rounded-lg border border-line p-4"><summary className="cursor-pointer font-semibold">Technical details</summary><dl className="mt-4 grid min-w-0 gap-3 text-sm"><div><dt className="text-muted">Page URL</dt><dd className="break-all">{pin.pageUrl}</dd></div><div><dt className="text-muted">Selector</dt><dd className="break-all font-mono">{pin.anchor.selector || 'Approximate anchor'}</dd></div><div><dt className="text-muted">Position</dt><dd>{pin.anchor.offsetX.toFixed(3)}, {pin.anchor.offsetY.toFixed(3)} · document {pin.anchor.documentX}, {pin.anchor.documentY}</dd></div><div><dt className="text-muted">Element</dt><dd>{pin.anchor.elementTag}</dd></div><div><dt className="text-muted">Viewport</dt><dd>{pin.context.viewport.width} × {pin.context.viewport.height}</dd></div><div><dt className="text-muted">Browser / device</dt><dd>{pin.context.browser} · {pin.context.device}</dd></div><div><dt className="text-muted">User agent</dt><dd className="break-all">{pin.context.userAgent}</dd></div><div><dt className="text-muted">Console errors</dt><dd>{pin.context.consoleErrors.length ? <ul className="grid gap-2">{pin.context.consoleErrors.map((entry, index) => <li className="break-words whitespace-pre-wrap" key={`${entry.at}-${index}`}>{entry.message}</li>)}</ul> : 'None captured'}</dd></div></dl></details>
    </div>}
  </Dialog>;
}
