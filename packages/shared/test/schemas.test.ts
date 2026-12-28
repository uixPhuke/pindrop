import assert from 'node:assert/strict';
import test from 'node:test';
import {
  anchorSchema,
  apiErrorResponseSchema,
  guestReplyBodySchema,
  ownerPinsListQuerySchema,
  pageUrlSchema,
  pinCreateBodySchema,
  pinCreateResponseSchema,
  pinStatusPatchBodySchema,
  projectCreateBodySchema,
  projectPatchBodySchema,
  projectsListQuerySchema,
  registerBodySchema,
  reviewLinkCreateBodySchema,
  reviewLinkCreateResponseSchema,
  widgetPinsListQuerySchema,
} from '../src/index.js';

const id = '507f1f77bcf86cd799439011';
const timestamp = '2026-12-27T12:00:00.000Z';
const anchor = {
  selector: '#hero',
  offsetX: 0.4,
  offsetY: 0.7,
  documentX: 300,
  documentY: 500,
  elementTag: 'button',
};
const context = {
  viewport: { width: 1440, height: 900 },
  userAgent: 'Test browser',
  browser: 'Test',
  device: 'desktop' as const,
  consoleErrors: [{ message: 'Request failed', at: timestamp }],
};
const pinInput = {
  pageUrl: 'https://staging.example.com/pricing',
  anchor,
  context,
  displayName: 'Alex',
  body: 'Please adjust the button.',
};

test('auth input normalizes email and rejects weak passwords and unknown keys', () => {
  const parsed = registerBodySchema.parse({ email: '  OWNER@EXAMPLE.COM  ', password: 'a secure passphrase' });
  assert.equal(parsed.email, 'owner@example.com');
  assert.equal(registerBodySchema.safeParse({ email: 'owner@example.com', password: 'short' }).success, false);
  assert.equal(registerBodySchema.safeParse({ ...parsed, admin: true }).success, false);
});

test('project input checks allowed exact origins and requires the site origin', () => {
  const valid = {
    name: 'Site review',
    siteUrl: 'https://staging.example.com/pricing',
    allowedDomains: ['https://staging.example.com'],
  };
  assert.equal(projectCreateBodySchema.safeParse(valid).success, true);
  assert.equal(projectCreateBodySchema.safeParse({ ...valid, siteUrl: `https://staging.example.com/${'é'.repeat(700)}` }).success, false);
  assert.equal(projectCreateBodySchema.safeParse({ ...valid, allowedDomains: ['https://other.example.com'] }).success, false);
  assert.equal(projectCreateBodySchema.safeParse({ ...valid, allowedDomains: ['https://*.example.com'] }).success, false);
  assert.equal(projectCreateBodySchema.safeParse({ ...valid, allowedDomains: ['https://staging.example.com/path'] }).success, false);
  assert.equal(projectPatchBodySchema.safeParse({}).success, false);
  assert.equal(projectPatchBodySchema.safeParse({ archived: true }).success, true);
});

test('review links have a bounded expiry and only return a raw token on creation', () => {
  const body = reviewLinkCreateBodySchema.parse({ label: 'Client round' });
  assert.equal(body.expiresInDays, 14);
  assert.equal(reviewLinkCreateBodySchema.safeParse({ label: 'Client', expiresInDays: 31 }).success, false);
  assert.equal(reviewLinkCreateResponseSchema.safeParse({
    link: { id, label: 'Client', createdAt: timestamp, expiresAt: timestamp, revokedAt: null },
    token: 'x'.repeat(43),
    reviewUrl: 'https://staging.example.com/pricing?pindrop_token=abc',
  }).success, true);
  assert.equal(reviewLinkCreateResponseSchema.safeParse({
    link: { id, label: 'Client', createdAt: timestamp, expiresAt: timestamp, revokedAt: null },
    token: 'x'.repeat(43),
    reviewUrl: `https://staging.example.com/${'p'.repeat(2020)}?pindrop_token=abc`,
  }).success, true);
});

test('pin input enforces anchors, context bounds, canonical page URLs, and text limits', () => {
  assert.equal(pinCreateBodySchema.safeParse(pinInput).success, true);
  assert.equal(anchorSchema.safeParse({ ...anchor, offsetX: 1.01 }).success, false);
  assert.equal(pinCreateBodySchema.safeParse({ ...pinInput, context: { ...context, consoleErrors: Array(11).fill(context.consoleErrors[0]) } }).success, false);
  assert.equal(pinCreateBodySchema.safeParse({ ...pinInput, body: '  ' }).success, false);
  assert.equal(pinCreateBodySchema.safeParse({ ...pinInput, body: 'bad\u0000text' }).success, false);
  assert.equal(pageUrlSchema.safeParse('https://staging.example.com/pricing?pindrop_token=secret').success, false);
});

test('pin and reply response schemas keep the documented shapes', () => {
  const pin = {
    id,
    projectId: id,
    pageUrl: pinInput.pageUrl,
    status: 'open' as const,
    anchor,
    createdBy: { kind: 'guest' as const, displayName: 'Alex' },
    firstReplyPreview: 'Please adjust the button.',
    replyCount: 1,
    context,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const firstReply = {
    id,
    pinId: id,
    author: { kind: 'guest' as const, displayName: 'Alex' },
    body: pinInput.body,
    createdAt: timestamp,
  };
  assert.equal(pinCreateResponseSchema.safeParse({ pin, firstReply }).success, true);
  assert.equal(pinCreateResponseSchema.safeParse({ pin: { ...pin, tokenHash: 'secret' }, firstReply }).success, false);
  assert.equal(guestReplyBodySchema.safeParse({ pageUrl: pinInput.pageUrl, displayName: 'Alex', body: 'Agreed' }).success, true);
  assert.equal(pinStatusPatchBodySchema.safeParse({ status: 'closed' }).success, false);
});

test('list queries enforce page scope, status, and bounded pagination', () => {
  assert.deepEqual(projectsListQuerySchema.parse({}), { includeArchived: false, limit: 30 });
  assert.equal(ownerPinsListQuerySchema.safeParse({ pagePath: '/pricing', status: 'resolved', limit: '100' }).success, true);
  assert.equal(ownerPinsListQuerySchema.safeParse({ pagePath: 'pricing' }).success, false);
  assert.equal(ownerPinsListQuerySchema.safeParse({ limit: '101' }).success, false);
  assert.equal(widgetPinsListQuerySchema.safeParse({ key: 'pk_example', pageUrl: pinInput.pageUrl }).success, true);
  assert.equal(widgetPinsListQuerySchema.safeParse({ key: 'pk_example', pageUrl: pinInput.pageUrl, otherProject: id }).success, false);
});

test('errors have a stable code, details, and request ID', () => {
  assert.equal(apiErrorResponseSchema.safeParse({
    error: {
      code: 'validation_error',
      message: 'Check the submitted fields.',
      details: [{ path: 'anchor.offsetX', message: 'Must be between 0 and 1' }],
      requestId: 'req_test',
    },
  }).success, true);
  assert.equal(apiErrorResponseSchema.safeParse({ error: { code: 'secret_leak', message: 'x', requestId: 'req_test' } }).success, false);
});
