import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ProjectsList } from '../components/ProjectsList';
import { filterProjects } from '../lib/projectList';

test('project list loads cursor pages and searches loaded projects', { timeout: 5000 }, async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'https://feedback.example.com/projects' });
  for (const name of ['window', 'self', 'document', 'HTMLElement', 'Node', 'Event', 'MouseEvent'] as const) {
    Object.defineProperty(globalThis, name, { configurable: true, value: name === 'window' || name === 'self' ? dom.window : dom.window[name] });
  }
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { configurable: true, value: true });
  const container = dom.window.document.getElementById('root');
  assert.ok(container);
  const root = createRoot(container);
  const originalFetch = globalThis.fetch;
  const makeProject = (id: string, name: string) => ({ id, name, siteUrl: 'https://staging.example.com/', allowedDomains: ['https://staging.example.com'], publicKey: 'pk_example', openPinCount: 2, archivedAt: null, lastWidgetSeenAt: null, createdAt: '2026-12-31T00:00:00.000Z', updatedAt: '2026-12-31T00:00:00.000Z' });
  const requested: string[] = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    requested.push(url);
    const next = url.includes('cursor=next');
    return new Response(JSON.stringify(next ? { items: [makeProject('bbbbbbbbbbbbbbbbbbbbbbbb', 'Beta')], nextCursor: null } : { items: [makeProject('aaaaaaaaaaaaaaaaaaaaaaaa', 'Alpha')], nextCursor: 'next' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    await act(async () => { root.render(<ProjectsList />); });
    assert.match(container.textContent ?? '', /Alpha/);
    assert.match(container.textContent ?? '', /Open pins2/);
    const more = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Load more');
    assert.ok(more);
    await act(async () => { more.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
    assert.match(container.textContent ?? '', /Beta/);
    assert.equal(requested.length, 2);
    assert.match(requested[1] ?? '', /cursor=next/);
    const loaded = [makeProject('aaaaaaaaaaaaaaaaaaaaaaaa', 'Alpha'), makeProject('bbbbbbbbbbbbbbbbbbbbbbbb', 'Beta')];
    assert.deepEqual(filterProjects(loaded, '  beta  ').map((project) => project.name), ['Beta']);
    assert.deepEqual(filterProjects(loaded, 'staging.example.com').map((project) => project.name), ['Alpha', 'Beta']);
    await act(async () => { root.unmount(); });
  } finally {
    globalThis.fetch = originalFetch;
    dom.window.close();
  }
});

test('project list explains the empty state and reloads archived projects', { timeout: 5000 }, async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'https://feedback.example.com/projects' });
  for (const name of ['window', 'self', 'document', 'HTMLElement', 'Node', 'Event', 'MouseEvent'] as const) {
    Object.defineProperty(globalThis, name, { configurable: true, value: name === 'window' || name === 'self' ? dom.window : dom.window[name] });
  }
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { configurable: true, value: true });
  const container = dom.window.document.getElementById('root');
  assert.ok(container);
  const root = createRoot(container);
  const originalFetch = globalThis.fetch;
  const requested: string[] = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    requested.push(url);
    const archived = url.includes('includeArchived=true');
    const items = archived ? [{ id: 'cccccccccccccccccccccccc', name: 'Old site', siteUrl: 'https://staging.example.com/', allowedDomains: ['https://staging.example.com'], publicKey: 'pk_example', openPinCount: 0, archivedAt: '2026-12-31T00:00:00.000Z', lastWidgetSeenAt: null, createdAt: '2026-12-31T00:00:00.000Z', updatedAt: '2026-12-31T00:00:00.000Z' }] : [];
    return new Response(JSON.stringify({ items, nextCursor: null }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    await act(async () => { root.render(<ProjectsList />); });
    assert.match(container.textContent ?? '', /No projects yet/);
    assert.match(container.textContent ?? '', /exact origin must be allowed/);
    const checkbox = container.querySelector<HTMLInputElement>('input[type="checkbox"]');
    assert.ok(checkbox);
    await act(async () => { checkbox.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
    assert.match(container.textContent ?? '', /Old site/);
    assert.equal(requested.length, 2);
    assert.match(requested[1] ?? '', /includeArchived=true/);
    await act(async () => { root.unmount(); });
  } finally {
    globalThis.fetch = originalFetch;
    dom.window.close();
  }
});
