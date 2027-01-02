'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import type { ProjectView } from '@pindrop/shared';
import { ApiRequestError, patchProject } from '@/lib/api';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { EmbedSnippetDialog } from './EmbedSnippetDialog';
import { ProjectForm } from './ProjectForm';
import { ReviewLinkDialog } from './ReviewLinkDialog';
import { ReviewLinkList } from './ReviewLinkList';

function utcDate(value: string): string { return `${value.slice(0, 16).replace('T', ' ')} UTC`; }

export function ProjectDetail({ initialProject, appOrigin }: { initialProject: ProjectView; appOrigin: string }) {
  const [project, setProject] = useState(initialProject);
  const [embedOpen, setEmbedOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [reviewLinkOpen, setReviewLinkOpen] = useState(false);
  const [reviewLinkRefresh, setReviewLinkRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const archiveButtonRef = useRef<HTMLButtonElement>(null);
  const archived = project.archivedAt !== null;
  const connected = project.lastWidgetSeenAt !== null;

  const updateArchive = async (archive: boolean) => {
    setBusy(true); setError('');
    let succeeded = false;
    try {
      const result = await patchProject(project.id, { archived: archive });
      setProject(result.project);
      setArchiveOpen(false);
      succeeded = true;
    } catch (failure) {
      if (failure instanceof ApiRequestError && failure.code === 'unauthenticated') {
        window.location.assign(`/login?next=${encodeURIComponent(`/projects/${project.id}`)}`);
        return;
      }
      setError('Could not change the project status. Try again.');
    } finally {
      setBusy(false);
      if (succeeded) requestAnimationFrame(() => archiveButtonRef.current?.focus());
    }
  };

  return <section className="grid max-w-5xl gap-6">
    <div><Link className="inline-flex min-h-10 items-center font-semibold text-accent underline" href="/projects">← Projects</Link><div className="mt-3 flex flex-wrap items-start justify-between gap-4"><div><h1 className="break-words text-3xl font-semibold tracking-tight sm:text-4xl">{project.name}</h1><p className="mt-2 break-all text-muted">{project.siteUrl}</p></div><span className="rounded-full border border-line bg-surface px-3 py-2 text-sm font-semibold">{archived ? 'Archived' : connected ? 'Widget connected' : 'Awaiting widget connection'}</span></div></div>
    {archived && <p className="rounded-lg border border-line bg-surface p-4 text-sm leading-6">This project is archived. Guest review access and writes are paused until you restore it.</p>}
    {error && !archiveOpen && <p role="alert" className="pd-field-error">{error}</p>}
    <div className="flex flex-wrap gap-3"><Link className="pd-button pd-button-primary" href={`/projects/${project.id}/feedback`}>View feedback</Link><Button variant="secondary" onClick={() => setEmbedOpen(true)}>Copy script tag</Button><Button variant="secondary" onClick={() => setEditOpen(true)}>Edit project</Button></div>
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="min-w-0 rounded-lg border border-line bg-surface p-5 sm:p-6"><h2 className="text-xl font-semibold">Setup</h2><dl className="mt-5 grid gap-4 text-sm"><div><dt className="text-muted">Widget status</dt><dd className="mt-1 font-semibold">{connected ? 'Widget connected' : 'Not connected yet'}</dd></div><div><dt className="text-muted">Last connected</dt><dd className="mt-1 font-semibold">{project.lastWidgetSeenAt ? utcDate(project.lastWidgetSeenAt) : 'No successful widget connection yet'}</dd></div><div><dt className="text-muted">Public project key</dt><dd className="mt-1 break-all font-mono">{project.publicKey}</dd></div><div><dt className="text-muted">Staging site</dt><dd className="mt-1 break-all"><a className="text-accent underline" href={project.siteUrl} target="_blank" rel="noopener noreferrer">{project.siteUrl}</a></dd></div></dl><p className="mt-5 text-sm leading-6 text-muted">Place the script tag on each reviewable page. A successful widget connection updates the status shown here.</p></section>
      <section className="min-w-0 rounded-lg border border-line bg-surface p-5 sm:p-6"><h2 className="text-xl font-semibold">Allowed origins</h2><p className="mt-2 text-sm leading-6 text-muted">Only these exact origins can make guest widget requests for this project.</p><ul className="mt-4 grid gap-2">{project.allowedDomains.map((origin) => <li className="break-all rounded-lg border border-line bg-canvas px-3 py-2 font-mono text-sm" key={origin}>{origin}</li>)}</ul></section>
    </div>
    <section className="min-w-0 rounded-lg border border-line bg-surface p-5 sm:p-6"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-semibold">Review links</h2><p className="mt-2 text-sm leading-6 text-muted">Create a time-limited link for each reviewer or review round. Existing links show their status without exposing a token.</p></div><Button disabled={archived} onClick={() => setReviewLinkOpen(true)}>Create review link</Button></div>{archived && <p className="mt-3 text-sm text-muted">Restore the project to create a new review link.</p>}<ReviewLinkList projectId={project.id} refreshKey={reviewLinkRefresh} /></section>
    <section className="rounded-lg border border-line bg-surface p-5 sm:p-6"><h2 className="text-xl font-semibold">Project status</h2><p className="mt-2 text-sm leading-6 text-muted">Archiving preserves feedback history and stops guest review access. You can restore the project later.</p><Button ref={archiveButtonRef} className="mt-4" variant={archived ? 'secondary' : 'danger'} disabled={busy} onClick={() => archived ? void updateArchive(false) : setArchiveOpen(true)}>{archived ? 'Restore project' : 'Archive project'}</Button></section>
    <EmbedSnippetDialog open={embedOpen} onClose={() => setEmbedOpen(false)} project={project} appOrigin={appOrigin} />
    {editOpen && <Dialog open title="Edit project" onClose={() => setEditOpen(false)}><ProjectForm project={project} onSaved={(updated) => { setProject(updated); setEditOpen(false); }} onCancel={() => setEditOpen(false)} /></Dialog>}
    {reviewLinkOpen && <ReviewLinkDialog projectId={project.id} onClose={() => setReviewLinkOpen(false)} onCreated={() => setReviewLinkRefresh((value) => value + 1)} />}
    {archiveOpen && <Dialog open title="Archive project?" onClose={() => { if (!busy) setArchiveOpen(false); }}><p className="leading-7 text-muted">Review links for this project will stop working while it is archived. Existing feedback remains available to you.</p>{error && <p className="pd-field-error mt-3" role="alert">{error}</p>}<div className="mt-5 flex flex-wrap gap-3"><Button variant="danger" disabled={busy} onClick={() => void updateArchive(true)}>{busy ? 'Archiving…' : 'Archive project'}</Button><Button variant="secondary" disabled={busy} onClick={() => setArchiveOpen(false)}>Cancel</Button></div></Dialog>}
  </section>;
}
