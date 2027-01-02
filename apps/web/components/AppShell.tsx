'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { OwnerMenu } from './OwnerMenu';

type ThemeChoice = 'system' | 'light' | 'dark';
const storageKey = 'pindrop-theme';

function savedTheme(): ThemeChoice {
  try {
    const value = window.localStorage.getItem(storageKey);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch { return 'system'; }
}

function ThemeSelect({ id, value, onChange }: { id: string; value: ThemeChoice; onChange: (value: ThemeChoice) => void }) {
  return (
    <div className="flex items-center gap-2">
      <label className="text-sm font-medium text-muted" htmlFor={id}>Theme</label>
      <select id={id} className="theme-select" value={value} onChange={(event) => {
        const next = event.target.value;
        if (next === 'system' || next === 'light' || next === 'dark') onChange(next);
      }}>
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </div>
  );
}

export function AppShell({ children, projectName, ownerEmail }: { children: ReactNode; projectName?: string; ownerEmail?: string }) {
  const pathname = usePathname();
  const [theme, setTheme] = useState<ThemeChoice>('system');
  useEffect(() => {
    const stored = savedTheme();
    setTheme(stored);
    if (stored === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = stored;
  }, []);
  const changeTheme = (next: ThemeChoice) => {
    setTheme(next);
    if (next === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = next;
    try { window.localStorage.setItem(storageKey, next); } catch { /* Theme still works for this visit. */ }
  };
  const context = projectName ?? (pathname?.startsWith('/projects/') ? 'Project workspace' : 'All projects');
  const brand = (
    <div className="flex items-center gap-3">
      <span className="brand-mark" aria-hidden="true">P</span>
      <span className="text-lg font-bold tracking-tight">PinDrop</span>
    </div>
  );
  const projectsLink = <Link className="nav-link" href="/projects" aria-current={pathname === '/projects' ? 'page' : undefined}>Projects</Link>;

  return (
    <div className="app-frame">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <aside className="desktop-sidebar">
        {brand}
        <div className="border-b border-line pb-5 text-xs font-semibold uppercase tracking-wider text-muted">{context}</div>
        <nav aria-label="Primary navigation" className="flex-1">{projectsLink}</nav>
        <div className="grid gap-4 border-t border-line pt-5">
          <ThemeSelect id="theme-desktop" value={theme} onChange={changeTheme} />
          {ownerEmail ? <OwnerMenu email={ownerEmail} /> : <span className="text-sm text-muted">Owner workspace</span>}
        </div>
      </aside>
      <header className="mobile-header">
        <div className="flex items-center justify-between gap-3">
          {brand}
          <ThemeSelect id="theme-mobile" value={theme} onChange={changeTheme} />
        </div>
        <nav aria-label="Primary navigation">{projectsLink}</nav>
        {ownerEmail && <OwnerMenu email={ownerEmail} />}
      </header>
      <main id="main-content" className="shell-main" tabIndex={-1}>
        <div className="shell-content">{children}</div>
      </main>
    </div>
  );
}
