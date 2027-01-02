import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { JSDOM } from 'jsdom';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { pinSummarySchema } from '@pindrop/shared';
import { FeedbackBoard } from '../components/FeedbackBoard';
import { FeedbackList } from '../components/FeedbackList';
import { FeedbackPage } from '../components/FeedbackPage';
import { createOwnerReply, listFeedback, updatePinStatus } from '../lib/api';

const projectId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const pin = pinSummarySchema.parse({
  id: 'bbbbbbbbbbbbbbbbbbbbbbbb', projectId, pageUrl: 'https://stage.example.com/pricing', status: 'open',
  anchor: { selector: '#button', offsetX: 0.5, offsetY: 0.5, documentX: 100, documentY: 200, elementTag: 'button' },
  createdBy: { kind: 'guest', displayName: 'Alex' }, firstReplyPreview: '<check this button>', replyCount: 2,
  context: { viewport: { width: 390, height: 844 }, browser: 'Safari', device: 'mobile' },
  createdAt: '2027-01-02T10:00:00.000Z', updatedAt: '2027-01-02T10:00:00.000Z',
});

test('feedback query sends scoped filters and a cursor', async () => {
  const originalFetch = globalThis.fetch;
  let requested = '';
  globalThis.fetch = async (input) => {
    requested = String(input);
    return new Response(JSON.stringify({ items: [pin], nextCursor: 'next' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const response = await listFeedback(projectId, { status: 'open', pagePath: '/pricing', device: 'mobile', cursor: 'older' });
    assert.equal(response.items[0]?.id, pin.id);
    const url = new URL(requested, 'https://feedback.example.com');
    assert.equal(url.pathname, `/api/v1/projects/${projectId}/pins`);
    assert.equal(url.searchParams.get('status'), 'open');
    assert.equal(url.searchParams.get('pagePath'), '/pricing');
    assert.equal(url.searchParams.get('device'), 'mobile');
    assert.equal(url.searchParams.get('cursor'), 'older');
  } finally { globalThis.fetch = originalFetch; }
});

test('list and board show the same plain-text summary and all status columns', () => {
  const list = renderToStaticMarkup(<FeedbackList pins={[pin]} />);
  const board = renderToStaticMarkup(<FeedbackBoard pins={[pin]} />);
  for (const markup of [list, board]) {
    assert.match(markup, /&lt;check this button&gt;/);
    assert.match(markup, /\/pricing/);
    assert.match(markup, /Alex/);
    assert.match(markup, /mobile/);
    assert.doesNotMatch(markup, /<check this button>/);
  }
  assert.match(board, /Open column/);
  assert.match(board, /In Progress column/);
  assert.match(board, /Resolved column/);
});

test('feedback page loads cursor pages and switches keyboard-accessible views', { timeout: 5000 }, async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: `https://feedback.example.com/projects/${projectId}/feedback` });
  for (const name of ['window', 'self', 'document', 'HTMLElement', 'Node', 'Event', 'MouseEvent'] as const) {
    Object.defineProperty(globalThis, name, { configurable: true, value: name === 'window' || name === 'self' ? dom.window : dom.window[name] });
  }
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { configurable: true, value: true });
  const container = dom.window.document.getElementById('root');
  assert.ok(container);
  const root = createRoot(container);
  const originalFetch = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = async (input) => {
    requests.push(String(input));
    const older = String(input).includes('cursor=older');
    return new Response(JSON.stringify({ items: older ? [{ ...pin, id: 'cccccccccccccccccccccccc', firstReplyPreview: 'Second pin' }] : [pin], nextCursor: older ? null : 'older' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    await act(async () => { root.render(<FeedbackPage projectId={projectId} projectName="Site" />); });
    assert.match(container.textContent ?? '', /1 loaded pin/);
    const button = (label: string) => {
      const found = Array.from(container.querySelectorAll('button')).find((item) => item.textContent === label);
      assert.ok(found); return found;
    };
    await act(async () => { button('Load more').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
    assert.match(container.textContent ?? '', /2 loaded pins/);
    assert.match(requests[1] ?? '', /cursor=older/);
    await act(async () => { button('Kanban').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
    assert.equal(button('Kanban').getAttribute('aria-pressed'), 'true');
    assert.ok(container.querySelector('[aria-label="Feedback board"]'));
    await act(async () => { root.unmount(); });
  } finally { globalThis.fetch = originalFetch; dom.window.close(); }
});

test('pin detail opens from the list and closes without losing loaded feedback', { timeout: 5000 }, async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: `https://feedback.example.com/projects/${projectId}/feedback` });
  for (const name of ['window', 'self', 'document', 'HTMLElement', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'FocusEvent'] as const) {
    Object.defineProperty(globalThis, name, { configurable: true, value: name === 'window' || name === 'self' ? dom.window : dom.window[name] });
  }
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { configurable: true, value: true });
  const container = dom.window.document.getElementById('root');
  assert.ok(container);
  const root = createRoot(container);
  const originalFetch = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = async (input) => {
    const url = String(input); urls.push(url);
    const payload = url.endsWith(`/pins/${pin.id}`) ? { pin: { ...pin, context: { ...pin.context, userAgent: 'Safari test', consoleErrors: [] } }, replies: [{ id: 'cccccccccccccccccccccccc', pinId: pin.id, author: { kind: 'guest', displayName: 'Alex' }, body: '<check this button>', createdAt: pin.createdAt }] } : { items: [pin], nextCursor: null };
    return new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    await act(async () => { root.render(<FeedbackPage projectId={projectId} projectName="Site" />); });
    const trigger = container.querySelector<HTMLButtonElement>('button[aria-label^="View pin from"]');
    assert.ok(trigger);
    await act(async () => { trigger.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
    assert.ok(dom.window.document.querySelector('[role="dialog"]'));
    assert.match(dom.window.document.body.textContent ?? '', /Technical details/);
    assert.match(dom.window.document.body.textContent ?? '', /<check this button>/);
    assert.equal(urls.length, 2);
    await act(async () => { dom.window.document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    assert.equal(dom.window.document.querySelector('[role="dialog"]'), null);
    assert.match(container.textContent ?? '', /1 loaded pin/);
    assert.equal(urls.length, 2);
    await act(async () => { root.unmount(); });
  } finally { globalThis.fetch = originalFetch; dom.window.close(); }
});

test('owner status and reply actions use the scoped write endpoints', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ path: string; method: string; body: string }> = [];
  globalThis.fetch = async (input, init) => {
    calls.push({ path: String(input), method: init?.method ?? 'GET', body: String(init?.body) });
    const payload = init?.method === 'PATCH' ? { pin: { ...pin, status: 'resolved', context: { ...pin.context, userAgent: 'Safari test', consoleErrors: [] } } } : { reply: { id: 'cccccccccccccccccccccccc', pinId: pin.id, author: { kind: 'owner', displayName: 'Owner' }, body: 'Fixed in staging.', createdAt: pin.createdAt } };
    return new Response(JSON.stringify(payload), { status: init?.method === 'PATCH' ? 200 : 201, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    assert.equal((await updatePinStatus(projectId, pin.id, 'resolved')).pin.status, 'resolved');
    assert.equal((await createOwnerReply(projectId, pin.id, 'Fixed in staging.')).reply.body, 'Fixed in staging.');
    assert.deepEqual(calls.map(({ method, body }) => [method, JSON.parse(body)]), [['PATCH', { status: 'resolved' }], ['POST', { body: 'Fixed in staging.' }]]);
    assert.equal(calls[0]?.path, `/api/v1/projects/${projectId}/pins/${pin.id}`);
    assert.equal(calls[1]?.path, `/api/v1/projects/${projectId}/pins/${pin.id}/replies`);
  } finally { globalThis.fetch = originalFetch; }
});
