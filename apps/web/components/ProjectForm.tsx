'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ProjectView } from '@pindrop/shared';
import { ApiRequestError, createProject, patchProject } from '@/lib/api';
import { exactOrigin, projectInput, siteOrigin } from '@/lib/projectForm';
import { Button } from './Button';
import { Field } from './Field';

export function ProjectForm({ project, onSaved, onCancel }: { project?: ProjectView; onSaved?: (updated: ProjectView) => void; onCancel?: () => void }) {
  const router = useRouter();
  const editing = Boolean(project);
  const [name, setName] = useState(project?.name ?? '');
  const [siteUrl, setSiteUrl] = useState(project?.siteUrl ?? '');
  const [extraOrigins, setExtraOrigins] = useState<string[]>(project?.allowedDomains.filter((origin) => origin !== siteOrigin(project.siteUrl)) ?? []);
  const [originDraft, setOriginDraft] = useState('');
  const [nameError, setNameError] = useState('');
  const [siteError, setSiteError] = useState('');
  const [originError, setOriginError] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const primaryOrigin = siteOrigin(siteUrl);

  const addOrigin = () => {
    setOriginError('');
    const origin = exactOrigin(originDraft);
    if (!origin) { setOriginError('Enter an exact HTTPS origin, or HTTP localhost origin.'); return; }
    if (origin === primaryOrigin || extraOrigins.includes(origin)) { setOriginDraft(''); return; }
    if (extraOrigins.length >= 19) { setOriginError('A project can have at most 20 allowed origins.'); return; }
    setExtraOrigins((current) => [...current, origin]);
    setOriginDraft('');
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNameError(''); setSiteError(''); setOriginError(''); setFormError('');
    if (originDraft.trim()) { setOriginError('Add or clear the pending origin before saving.'); return; }
    const parsed = projectInput(name, siteUrl, extraOrigins);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === 'name') setNameError('Enter a name up to 100 characters.');
        if (issue.path[0] === 'siteUrl') setSiteError('Enter an HTTPS staging URL, or HTTP localhost URL.');
        if (issue.path[0] === 'allowedDomains') setOriginError('The staging site origin must be allowed.');
      }
      return;
    }
    setBusy(true);
    try {
      if (project) {
        const result = await patchProject(project.id, parsed.data);
        onSaved?.(result.project);
      } else {
        const result = await createProject(parsed.data);
        router.push(`/projects/${result.project.id}`);
        router.refresh();
      }
    } catch (failure) {
      if (failure instanceof ApiRequestError && failure.code === 'unauthenticated') {
        window.location.assign(`/login?next=${encodeURIComponent(project ? `/projects/${project.id}` : '/projects/new')}`);
        return;
      }
      setFormError(failure instanceof ApiRequestError && failure.code === 'rate_limited' ? 'Too many changes. Wait a minute, then try again.' : `Could not ${editing ? 'save' : 'create'} the project. Check the site URL and origins, then try again.`);
    } finally { setBusy(false); }
  }

  return <section className={editing ? '' : 'max-w-2xl'}>
    {!editing && <><Link className="inline-flex min-h-10 items-center font-semibold text-accent underline" href="/projects">← Projects</Link><h1 className="mt-4 text-3xl font-semibold tracking-tight">New project</h1><p className="mt-2 leading-7 text-muted">Add the staging site clients will review. The site origin is always allowed; add other exact origins only if the widget also runs there.</p></>}
    <form className={editing ? 'grid gap-6' : 'mt-7 grid gap-6 rounded-lg border border-line bg-surface p-5 sm:p-8'} onSubmit={submit} noValidate>
      <Field label="Project name" required error={nameError} controlProps={{ name: 'name', maxLength: 100, value: name, onChange: (event) => setName(event.target.value) }} />
      <Field label="Staging site URL" required error={siteError} hint="Use HTTPS; HTTP is accepted only for localhost development." controlProps={{ name: 'siteUrl', type: 'url', placeholder: 'https://staging.example.com', value: siteUrl, onChange: (event) => setSiteUrl(event.target.value) }} />
      <fieldset className="grid gap-3"><legend className="pd-field-label">Allowed origins</legend><p className="text-sm leading-6 text-muted">Guest widget requests work only from these exact origins, including scheme and port. The staging site origin is included automatically.</p>
        <ul className="flex flex-wrap gap-2" aria-label="Allowed origins">{primaryOrigin && <li className="origin-chip"><span className="min-w-0 break-all">{primaryOrigin}</span><span className="text-xs text-muted">Site</span></li>}{extraOrigins.filter((origin) => origin !== primaryOrigin).map((origin) => <li className="origin-chip" key={origin}><span className="min-w-0 break-all">{origin}</span><button type="button" className="origin-remove" aria-label={`Remove allowed origin ${origin}`} onClick={() => setExtraOrigins((current) => current.filter((item) => item !== origin))}>×</button></li>)}</ul>
        <Field label="Add another origin" error={originError} hint="Example: https://preview.example.com:8443" controlProps={{ name: 'additionalOrigin', type: 'url', value: originDraft, onChange: (event) => setOriginDraft(event.target.value), onKeyDown: (event) => { if (event.key === 'Enter') { event.preventDefault(); addOrigin(); } } }} />
        <Button variant="secondary" className="justify-self-start" onClick={addOrigin}>Add origin</Button>
      </fieldset>
      {formError && <p className="pd-field-error" role="alert">{formError}</p>}
      <div className="flex flex-wrap gap-3"><Button type="submit" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Create project'}</Button>{editing ? <Button variant="secondary" onClick={onCancel}>Cancel</Button> : <Link className="pd-button pd-button-secondary" href="/projects">Cancel</Link>}</div>
    </form>
  </section>;
}
