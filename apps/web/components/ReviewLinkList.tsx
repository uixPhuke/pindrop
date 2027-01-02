'use client';

import { useEffect, useRef, useState } from 'react';
import type { ReviewLinkView } from '@pindrop/shared';
import { ApiRequestError, listReviewLinks, revokeReviewLink } from '@/lib/api';
import { reviewLinkDate, reviewLinkState } from '@/lib/reviewLink';
import { Button } from './Button';
import { Dialog } from './Dialog';

export function ReviewLinkList({ projectId, refreshKey }: { projectId: string; refreshKey: number }) {
  const [items, setItems] = useState<ReviewLinkView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [target, setTarget] = useState<ReviewLinkView | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    listReviewLinks(projectId).then((result) => {
      if (!active) return;
      setItems(result.items); setLoading(false); setError('');
    }).catch((failure: unknown) => {
      if (!active) return;
      if (failure instanceof ApiRequestError && failure.code === 'unauthenticated') {
        window.location.assign(`/login?next=${encodeURIComponent(`/projects/${projectId}`)}`);
        return;
      }
      setError('Could not load review links. Try again.'); setLoading(false);
    });
    return () => { active = false; };
  }, [projectId, refreshKey, reloadKey]);

  const refresh = () => { setLoading(true); setError(''); setReloadKey((value) => value + 1); };
  const revoke = async () => {
    if (!target) return;
    setRevoking(true); setError('');
    let succeeded = false;
    try {
      await revokeReviewLink(projectId, target.id);
      setItems((current) => current.map((link) => link.id === target.id ? { ...link, revokedAt: new Date().toISOString() } : link));
      setTarget(null);
      succeeded = true;
    } catch (failure) {
      if (failure instanceof ApiRequestError && failure.code === 'unauthenticated') {
        window.location.assign(`/login?next=${encodeURIComponent(`/projects/${projectId}`)}`);
        return;
      }
      setError('Could not revoke this link. Try again.');
    } finally {
      setRevoking(false);
      if (succeeded) requestAnimationFrame(() => listRef.current?.focus());
    }
  };

  return <div ref={listRef} tabIndex={-1}>
    {loading ? <p role="status" className="mt-4 text-sm text-muted">Loading review links…</p> : <>
      {error && !target && <div className="mt-4 flex flex-wrap items-center gap-3" role="alert"><span className="pd-field-error">{error}</span><Button variant="secondary" onClick={refresh}>Retry</Button></div>}
      {items.length === 0 && !error ? <p className="mt-4 text-sm leading-6 text-muted">No review links yet. Create one to invite a reviewer.</p> : null}
      {items.length > 0 && <ul className="mt-5 grid gap-3" aria-label="Review links">{items.map((link) => {
        const state = reviewLinkState(link, Date.now());
        return <li className="min-w-0 rounded-lg border border-line bg-canvas p-4" key={link.id}>
          <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h3 className="break-words font-semibold">{link.label}</h3><p className="mt-1 text-sm text-muted">Created {reviewLinkDate(link.createdAt)} · Expires {reviewLinkDate(link.expiresAt)}</p>{link.revokedAt && <p className="mt-1 text-sm text-muted">Revoked {reviewLinkDate(link.revokedAt)}</p>}</div><span className="rounded-full border border-line bg-surface px-2 py-1 text-xs font-semibold">{state}</span></div>
          {state === 'Active' && <Button className="mt-3" variant="danger" onClick={() => setTarget(link)}>Revoke {link.label}</Button>}
        </li>;
      })}</ul>}
    </>}
    {target && <Dialog open title="Revoke review link?" onClose={() => { if (!revoking) setTarget(null); }}>
      <p className="leading-7 text-muted">Revoke “{target.label}”? Anyone using this link will lose access. This cannot be undone.</p>
      {error && <p role="alert" className="pd-field-error mt-3">{error}</p>}
      <div className="mt-5 flex flex-wrap gap-3"><Button variant="danger" disabled={revoking} onClick={() => void revoke()}>{revoking ? 'Revoking…' : 'Revoke link'}</Button><Button variant="secondary" disabled={revoking} onClick={() => setTarget(null)}>Cancel</Button></div>
    </Dialog>}
  </div>;
}
