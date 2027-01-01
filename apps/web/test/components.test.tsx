import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AppShell } from '../components/AppShell';
import { Button } from '../components/Button';
import { Dialog } from '../components/Dialog';
import { Field } from '../components/Field';
import { safeReturnTo } from '../lib/returnTo';
import { exactOrigin, projectInput, siteOrigin } from '../lib/projectForm';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'https://feedback.example.com/' });
for (const name of ['window', 'self', 'document', 'HTMLElement', 'Node', 'Event', 'KeyboardEvent', 'MouseEvent'] as const) {
  Object.defineProperty(globalThis, name, { configurable: true, value: name === 'window' || name === 'self' ? dom.window : dom.window[name] });
}
Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { configurable: true, value: true });

const container = dom.window.document.getElementById('root');
if (!container) throw new Error('Missing test root');
const root = createRoot(container);

test('dialog traps and restores keyboard focus, and Field connects errors to its input', async () => {
  function Harness() {
    const [open, setOpen] = useState(false);
    return <>
      <Button onClick={() => setOpen(true)}>Open dialog</Button>
      <Dialog open={open} title="Create project" onClose={() => setOpen(false)}>
        <Field id="project-name" label="Project name" required hint="Shown to reviewers" error="Enter a name" controlProps={{ name: 'name' }} />
        <Button onClick={() => setOpen(false)}>Save</Button>
      </Dialog>
    </>;
  }
  await act(async () => { root.render(<Harness />); });
  const opener = container.querySelector('button');
  assert.ok(opener);
  opener.focus();
  await act(async () => { opener.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
  const dialog = dom.window.document.querySelector('[role="dialog"]');
  assert.ok(dialog);
  assert.equal(dialog.getAttribute('aria-modal'), 'true');
  assert.equal(dom.window.document.activeElement?.getAttribute('aria-label'), 'Close dialog');
  const input = dialog.querySelector('input');
  assert.ok(input);
  assert.equal(dialog.querySelector('label')?.htmlFor, input.id);
  assert.equal(input.getAttribute('aria-invalid'), 'true');
  assert.equal(input.getAttribute('aria-required'), 'true');
  assert.equal(input.getAttribute('aria-describedby'), 'project-name-hint project-name-error');
  assert.equal(dialog.querySelector('[role="alert"]')?.textContent, 'Enter a name');
  const close = dialog.querySelector('button');
  const save = dialog.querySelectorAll('button')[1];
  assert.ok(close && save);
  save.focus();
  await act(async () => { dom.window.document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })); });
  assert.equal(dom.window.document.activeElement, close);
  await act(async () => { dom.window.document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true })); });
  assert.equal(dom.window.document.activeElement, save);
  await act(async () => { dom.window.document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
  assert.equal(dom.window.document.querySelector('[role="dialog"]'), null);
  assert.equal(dom.window.document.activeElement, opener);
});

test('theme choice persists and the shell provides a skip link and named navigation', async () => {
  dom.window.localStorage.clear();
  await act(async () => { root.render(<AppShell><h1>Projects</h1></AppShell>); });
  const desktop = dom.window.document.querySelector<HTMLSelectElement>('#theme-desktop');
  assert.ok(desktop);
  assert.equal(desktop.value, 'system');
  await act(async () => {
    desktop.value = 'dark';
    desktop.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  });
  assert.equal(dom.window.document.documentElement.dataset.theme, 'dark');
  assert.equal(dom.window.localStorage.getItem('pindrop-theme'), 'dark');
  assert.equal(dom.window.document.querySelector('.skip-link')?.getAttribute('href'), '#main-content');
  assert.equal(dom.window.document.querySelectorAll('nav[aria-label="Primary navigation"]').length, 2);
  assert.equal(dom.window.document.querySelector('main')?.id, 'main-content');
  await act(async () => { root.render(<AppShell><h1>Projects</h1></AppShell>); });
  assert.equal(dom.window.document.querySelector<HTMLSelectElement>('#theme-desktop')?.value, 'dark');
  await act(async () => { root.render(<div />); });
  await act(async () => { root.render(<AppShell><h1>Projects</h1></AppShell>); });
  assert.equal(dom.window.document.querySelector<HTMLSelectElement>('#theme-desktop')?.value, 'dark');
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
});

test('return paths stay within dashboard routes', () => {
  assert.equal(safeReturnTo('/projects/abc?status=open'), '/projects/abc?status=open');
  for (const candidate of ['https://evil.example', '//evil.example', '/\\evil.example', '/login', '/projects-evil']) assert.equal(safeReturnTo(candidate), '/');
});

test('project form input keeps the site origin and rejects invalid extras', () => {
  assert.equal(siteOrigin('https://staging.example.com/path'), 'https://staging.example.com');
  assert.equal(siteOrigin('http://staging.example.com'), null);
  assert.equal(exactOrigin('https://preview.example.com:8443/'), 'https://preview.example.com:8443');
  assert.equal(exactOrigin('https://preview.example.com/path'), null);
  assert.equal(projectInput('Site', 'https://staging.example.com/path', ['https://preview.example.com']).data?.allowedDomains.join(','), 'https://staging.example.com,https://preview.example.com');
  assert.equal(projectInput(' ', 'https://staging.example.com', []).success, false);
});
