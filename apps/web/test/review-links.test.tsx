import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ReviewLinkDialog } from '../components/ReviewLinkDialog';
import { ReviewLinkList } from '../components/ReviewLinkList';
import { reviewLinkDate, reviewLinkState } from '../lib/reviewLink';
import { createReviewLink, listReviewLinks } from '../lib/api';

const projectId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const linkId = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const createdAt = '2027-01-02T10:00:00.000Z';
const expiresAt = '2028-01-02T10:00:00.000Z';
const link = { id: linkId, label: 'Client review', createdAt, expiresAt, revokedAt: null };

function environment() {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'https://feedback.example.com/projects/' + projectId });
  for (const name of ['window', 'self', 'document', 'HTMLElement', 'Node', 'Event', 'MouseEvent', 'FocusEvent'] as const) {
    Object.defineProperty(globalThis, name, { configurable: true, value: name === 'window' || name === 'self' ? dom.window : dom.window[name] });
  }
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { configurable: true, value: true });
  Object.defineProperty(globalThis, 'requestAnimationFrame', { configurable: true, value: (callback: FrameRequestCallback) => setTimeout(callback, 0) });
  const container = dom.window.document.getElementById('root');
  assert.ok(container);
  return { dom, container, root: createRoot(container) };
}

function click(dom: JSDOM, label: string) {
  const button = Array.from(dom.window.document.querySelectorAll('button')).find((item) => item.textContent === label);
  assert.ok(button, `Missing button: ${label}`);
  button.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
}

test('review link state and dates distinguish active, expired, and revoked', () => {
  assert.equal(reviewLinkState(link, Date.parse(createdAt)), 'Active');
  assert.equal(reviewLinkState(link, Date.parse(expiresAt)), 'Expired');
  assert.equal(reviewLinkState({ ...link, revokedAt: createdAt }, Date.parse(createdAt)), 'Revoked');
  assert.equal(reviewLinkDate(createdAt), '2027-01-02 10:00 UTC');
});

test('API client returns the one-time URL only from creation', async () => {
  const originalFetch = globalThis.fetch;
  const requests: Array<{ path: string; method: string; body: string | undefined }> = [];
  const reviewUrl = 'https://staging.example.com/?pindrop_token=secret-review-capability';
  globalThis.fetch = async (input, init) => {
    requests.push({ path: String(input), method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? init.body : undefined });
    return new Response(JSON.stringify(init?.method === 'POST' ? { link, token: 'x'.repeat(43), reviewUrl } : { items: [link] }), { status: init?.method === 'POST' ? 201 : 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const created = await createReviewLink(projectId, { label: 'Client review', expiresInDays: 14 });
    assert.equal(created.reviewUrl, reviewUrl);
    assert.equal(created.token.length, 43);
    const existing = await listReviewLinks(projectId);
    assert.equal(JSON.stringify(existing).includes('secret-review-capability'), false);
    assert.deepEqual(JSON.parse(requests[0]?.body ?? ''), { label: 'Client review', expiresInDays: 14 });
    assert.equal(requests[0]?.method, 'POST');
    assert.equal(requests[1]?.method, 'GET');
  } finally { globalThis.fetch = originalFetch; }
});

test('existing rows omit tokens and revocation requires confirmation', { timeout: 5000 }, async () => {
  const { dom, container, root } = environment();
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = async (input, init) => {
    calls.push(`${init?.method ?? 'GET'} ${String(input)}`);
    if (init?.method === 'DELETE') return new Response(null, { status: 204 });
    return new Response(JSON.stringify({ items: [link] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    await act(async () => { root.render(<ReviewLinkList projectId={projectId} refreshKey={0} />); });
    assert.match(container.textContent ?? '', /Client review/);
    assert.match(container.textContent ?? '', /Expires 2028-01-02 10:00 UTC/);
    assert.doesNotMatch(dom.window.document.body.textContent ?? '', /secret-review-capability|pindrop_token/);
    await act(async () => click(dom, 'Revoke Client review'));
    assert.match(dom.window.document.body.textContent ?? '', /Anyone using this link will lose access/);
    assert.equal(calls.length, 1);
    await act(async () => click(dom, 'Cancel'));
    assert.equal(calls.length, 1);
    await act(async () => click(dom, 'Revoke Client review'));
    await act(async () => click(dom, 'Revoke link'));
    assert.equal(calls.length, 2);
    assert.match(calls[1] ?? '', new RegExp(`DELETE /api/v1/projects/${projectId}/review-links/${linkId}`));
    assert.match(container.textContent ?? '', /Revoked/);
    assert.doesNotMatch(container.textContent ?? '', /Revoke Client review/);
    await act(async () => { root.unmount(); });
  } finally { globalThis.fetch = originalFetch; dom.window.close(); }
});

test('creation form defaults to 14 days and rejects an empty label', { timeout: 5000 }, async () => {
  const { dom, container, root } = environment();
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('Unexpected request'); };
  try {
    await act(async () => { root.render(<ReviewLinkDialog projectId={projectId} onClose={() => root.render(null)} onCreated={() => {} } />); });
    assert.equal(dom.window.document.querySelector<HTMLInputElement>('input[name="expiresInDays"]')?.value, '14');
    await act(async () => click(dom, 'Create review link'));
    assert.match(dom.window.document.body.textContent ?? '', /Enter a label of 1–80 characters/);
    assert.equal(calls, 0);
    await act(async () => click(dom, 'Cancel'));
    assert.equal(container.textContent, '');
    await act(async () => { root.unmount(); });
  } finally { globalThis.fetch = originalFetch; dom.window.close(); }
});
