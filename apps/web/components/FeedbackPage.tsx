'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { PinSummary, PinView } from '@pindrop/shared';
import { ApiRequestError, listFeedback } from '@/lib/api';
import { Button } from './Button';
import { FeedbackBoard } from './FeedbackBoard';
import { FeedbackFilters, type FeedbackFilterValue } from './FeedbackFilters';
import { FeedbackList } from './FeedbackList';
import { PinDetailPanel } from './PinDetailPanel';

export function FeedbackPage({ projectId, projectName }: { projectId: string; projectName: string }) {
  const [filters, setFilters] = useState<FeedbackFilterValue>({});
  const [view, setView] = useState<'list' | 'board'>('list');
  const [items, setItems] = useState<PinSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const generation = useRef(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const redirect = (failure: unknown) => {
    if (!(failure instanceof ApiRequestError) || failure.code !== 'unauthenticated') return false;
    window.location.assign(`/login?next=${encodeURIComponent(`/projects/${projectId}/feedback`)}`);
    return true;
  };

  useEffect(() => {
    const controller = new AbortController();
    const current = generation.current;
    listFeedback(projectId, { ...filters, signal: controller.signal }).then((result) => {
      if (controller.signal.aborted || current !== generation.current) return;
      setItems(result.items); setCursor(result.nextCursor); setLoading(false);
    }).catch((failure: unknown) => {
      if (controller.signal.aborted || current !== generation.current || redirect(failure)) return;
      setError('Could not load feedback. Try again.'); setLoading(false);
    });
    return () => controller.abort();
  }, [projectId, filters, reload]);

  const changeFilters = (next: FeedbackFilterValue) => { generation.current += 1; setFilters(next); setItems([]); setCursor(null); setLoading(true); setError(''); };
  const retry = () => { generation.current += 1; setItems([]); setCursor(null); setLoading(true); setError(''); setReload((value) => value + 1); };
  const more = async () => {
    if (!cursor || loadingMore) return;
    const current = generation.current;
    setLoadingMore(true); setError('');
    try {
      const result = await listFeedback(projectId, { ...filters, cursor });
      if (current !== generation.current) return;
      setItems((existing) => [...existing, ...result.items]); setCursor(result.nextCursor);
    } catch (failure) {
      if (current === generation.current && !redirect(failure)) setError('Could not load more feedback. Try again.');
    } finally { if (current === generation.current) setLoadingMore(false); }
  };

  const filtered = Boolean(filters.status || filters.pagePath || filters.device);
  const onPinChanged = (updated: PinView) => {
    setItems((current) => current.map((item) => item.id === updated.id ? { ...item, status: updated.status, replyCount: updated.replyCount, updatedAt: updated.updatedAt } : item));
  };
  const closePin = () => {
    const removed = Boolean(filters.status && items.some((item) => item.id === selected && item.status !== filters.status));
    if (removed) setItems((current) => current.filter((item) => item.id !== selected));
    setSelected(null);
    if (removed) requestAnimationFrame(() => headingRef.current?.focus());
  };
  return <section className="grid min-w-0 gap-6">
    <div><Link className="inline-flex min-h-10 items-center font-semibold text-accent underline" href={`/projects/${projectId}`}>← {projectName}</Link><h1 ref={headingRef} tabIndex={-1} className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Feedback</h1><p className="mt-2 text-muted">Review comments on this project’s staging pages.</p></div>
    <FeedbackFilters value={filters} onChange={changeFilters} />
    <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted" role="status">{loading ? 'Loading feedback…' : `${items.length} loaded ${items.length === 1 ? 'pin' : 'pins'}${cursor ? ' · More available' : ''}`}</p><div className="flex gap-2" role="group" aria-label="Feedback view"><Button variant={view === 'list' ? 'primary' : 'secondary'} aria-pressed={view === 'list'} onClick={() => setView('list')}>List</Button><Button variant={view === 'board' ? 'primary' : 'secondary'} aria-pressed={view === 'board'} onClick={() => setView('board')}>Kanban</Button></div></div>
    {error && <div role="alert" className="flex flex-wrap items-center gap-3"><p className="pd-field-error">{error}</p>{!items.length && <Button variant="secondary" onClick={retry}>Retry</Button>}</div>}
    {!loading && !error && !items.length && <div className="rounded-lg border border-line bg-surface p-6"><h2 className="text-xl font-semibold">{filtered ? 'No feedback matches these filters' : 'No feedback yet'}</h2><p className="mt-2 text-muted">{filtered ? 'Try a different status, page path, or device.' : 'Pins from reviewers will appear here.'}</p>{filtered && <Button className="mt-4" variant="secondary" onClick={() => changeFilters({})}>Clear filters</Button>}</div>}
    {items.length > 0 && (view === 'list' ? <FeedbackList pins={items} onSelect={setSelected} /> : <FeedbackBoard pins={items} onSelect={setSelected} />)}
    {cursor && !loading && <Button className="justify-self-start" variant="secondary" disabled={loadingMore} onClick={() => void more()}>{loadingMore ? 'Loading…' : 'Load more'}</Button>}
    {selected && <PinDetailPanel projectId={projectId} pinId={selected} onClose={closePin} onChanged={onPinChanged} />}
  </section>;
}
