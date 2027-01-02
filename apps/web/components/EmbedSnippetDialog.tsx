'use client';

import { useRef, useState } from 'react';
import type { ProjectView } from '@pindrop/shared';
import { cspExample, embedSnippet } from '@/lib/embedSnippet';
import { Button } from './Button';
import { Dialog } from './Dialog';

export function EmbedSnippetDialog({ open, onClose, project, appOrigin }: { open: boolean; onClose: () => void; project: ProjectView; appOrigin: string }) {
  const [copyState, setCopyState] = useState('');
  const fallbackRef = useRef<HTMLTextAreaElement>(null);
  const snippet = embedSnippet(appOrigin, project);
  const close = () => { setCopyState(''); onClose(); };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopyState('Script tag copied.');
    } catch {
      setCopyState('Clipboard access is unavailable. Select and copy the script tag below.');
      fallbackRef.current?.focus();
      fallbackRef.current?.select();
    }
  };

  return <Dialog open={open} title="Embed PinDrop" onClose={close}>
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
      <p className="leading-7 text-muted">Add this tag to every staging page clients will review. The key identifies this project; a review link is still required to access feedback.</p>
      <div className="min-w-0"><h3 className="pd-field-label">Script tag</h3><pre className="mt-2 max-w-full overflow-x-auto rounded-lg border border-line bg-canvas p-4 text-sm"><code><span className="text-accent">&lt;script</span> async src=&quot;{new URL('/widget.js', appOrigin).toString()}&quot; data-pindrop-key=&quot;{project.publicKey}&quot;<span className="text-accent">&gt;&lt;/script&gt;</span></code></pre></div>
      <textarea ref={fallbackRef} className="pd-field-control min-h-20 font-mono text-xs" aria-label="Copyable script tag" readOnly value={snippet} onFocus={(event) => event.currentTarget.select()} />
      <Button className="justify-self-start" onClick={copy}>Copy script tag</Button>
      <p className="text-sm" role="status" aria-live="polite">{copyState}</p>
      <div className="min-w-0"><h3 className="pd-field-label">Content Security Policy</h3><p className="mt-2 text-sm leading-6 text-muted">Allow the PinDrop origin in the staging site’s script and connection policies. Keep your existing policy entries.</p><pre className="mt-2 max-w-full overflow-x-auto rounded-lg border border-line bg-canvas p-4 text-sm"><code>{cspExample(appOrigin)}</code></pre></div>
      <p className="text-sm leading-6 text-muted">Optional placement: add <code>data-pindrop-placement=&quot;bottom-left&quot;</code> to the script tag. Use <code>Referrer-Policy: no-referrer</code> on review pages.</p>
    </div>
  </Dialog>;
}
