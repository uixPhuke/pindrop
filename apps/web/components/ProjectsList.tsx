'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { ProjectView } from '@pindrop/shared';
import { ApiRequestError, listProjects } from '@/lib/api';
import { filterProjects } from '@/lib/projectList';
import { Button } from './Button';

function redirectForExpiredSession(error: unknown): boolean {
  if (error instanceof ApiRequestError && error.code === 'unauthenticated') {
    window.location.assign(`/login?next=${encodeURIComponent('/projects')}`);
    return true;
  }
  return false;
}

export function ProjectsList() {
  const [items, setItems] = useState<ProjectView[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const requestGeneration = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const generation = requestGeneration.current;
    listProjects({ includeArchived, signal: controller.signal }).then((result) => {
      if (controller.signal.aborted || generation !== requestGeneration.current) return;
      setItems(result.items);
      setCursor(result.nextCursor);
      setLoading(false);
    }).catch((failure: unknown) => {
      if (controller.signal.aborted || generation !== requestGeneration.current || redirectForExpiredSession(failure)) return;
      setError('Could not load projects. Try again.');
      setLoading(false);
    });
    return () => controller.abort();
  }, [includeArchived, version]);

  const filtered = useMemo(() => filterProjects(items, search), [items, search]);
  const reload = () => { requestGeneration.current += 1; setItems([]); setCursor(null); setError(''); setLoading(true); setLoadingMore(false); setVersion((value) => value + 1); };
  const changeArchived = (checked: boolean) => { requestGeneration.current += 1; setIncludeArchived(checked); setItems([]); setCursor(null); setError(''); setLoading(true); setLoadingMore(false); };
  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    const generation = requestGeneration.current;
    setLoadingMore(true); setError('');
    try {
      const result = await listProjects({ includeArchived, cursor });
      if (generation !== requestGeneration.current) return;
      setItems((current) => [...current, ...result.items]);
      setCursor(result.nextCursor);
    } catch (failure) {
      if (generation === requestGeneration.current && !redirectForExpiredSession(failure)) setError('Could not load more projects. Try again.');
    } finally { if (generation === requestGeneration.current) setLoadingMore(false); }
  };

  return <section className="grid gap-6">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><p className="text-sm font-semibold uppercase tracking-[.16em] text-accent">Workspace</p><h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Projects</h1><p className="mt-2 text-muted">Manage staging sites and their feedback.</p></div>
      <Link className="pd-button pd-button-primary" href="/projects/new">New project</Link>
    </div>
    <div className="flex flex-wrap items-end gap-4">
      <div className="grid min-w-[min(100%,260px)] flex-1 gap-1"><label className="pd-field-label" htmlFor="project-search">Search loaded projects</label><input className="pd-field-control" id="project-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      <label className="flex min-h-10 items-center gap-2 text-sm font-medium"><input type="checkbox" checked={includeArchived} onChange={(event) => changeArchived(event.target.checked)} /> Include archived</label>
    </div>
    {loading ? <p role="status" className="text-muted">Loading projects…</p> : <>
      {error && <div className="flex flex-wrap items-center gap-3" role="alert"><p className="pd-field-error">{error}</p>{items.length === 0 && <Button variant="secondary" onClick={reload}>Retry</Button>}</div>}
      {items.length === 0 && !error ? <div className="rounded-lg border border-line bg-surface p-6 sm:p-8"><h2 className="text-xl font-semibold">No projects yet</h2><p className="mt-2 max-w-xl leading-7 text-muted">Add a staging site to begin. Its exact origin must be allowed before clients can use the widget there.</p><Link className="pd-button pd-button-primary mt-5" href="/projects/new">Create your first project</Link></div> : null}
      {items.length > 0 && filtered.length === 0 ? <div className="rounded-lg border border-line bg-surface p-6"><p>No loaded projects match your search.</p><Button variant="secondary" className="mt-4" onClick={() => setSearch('')}>Clear search</Button></div> : null}
      {filtered.length > 0 && <ul className="grid gap-4 lg:grid-cols-2" aria-label="Projects">{filtered.map((project) => <li className="min-w-0 rounded-lg border border-line bg-surface p-5 sm:p-6" key={project.id}>
        <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="break-words text-lg font-semibold"><Link className="text-accent underline" href={`/projects/${project.id}`}>{project.name}</Link></h2>{project.archivedAt && <span className="rounded-full border border-line px-2 py-1 text-xs font-semibold">Archived</span>}</div>
        <p className="mt-2 break-all text-sm text-muted">{project.siteUrl}</p>
        <dl className="mt-5 grid grid-cols-2 gap-4 text-sm"><div><dt className="text-muted">Open pins</dt><dd className="mt-1 font-semibold">{project.openPinCount}</dd></div><div><dt className="text-muted">Allowed origins</dt><dd className="mt-1 font-semibold">{project.allowedDomains.length}</dd></div><div className="col-span-2"><dt className="text-muted">Widget activity</dt><dd className="mt-1 font-semibold">{project.lastWidgetSeenAt ? new Date(project.lastWidgetSeenAt).toLocaleDateString() : 'Not connected yet'}</dd></div></dl>
      </li>)}</ul>}
      {cursor && <div className="flex flex-wrap items-center gap-3"><Button variant="secondary" onClick={loadMore} disabled={loadingMore}>{loadingMore ? 'Loading…' : 'Load more'}</Button><span className="text-sm text-muted">Search covers loaded projects. Load more to search older projects.</span></div>}
    </>}
  </section>;
}
