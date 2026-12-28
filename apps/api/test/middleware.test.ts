import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express, { type Express } from 'express';
import { apiErrorResponseSchema } from '@pindrop/shared';
import { z } from 'zod';
import { createApp } from '../src/app.js';
import { readEnv } from '../src/config/env.js';
import { errorHandler, notFound } from '../src/middleware/errorHandler.js';
import { createRateLimiter } from '../src/middleware/rateLimit.js';
import { requestId } from '../src/middleware/requestId.js';
import { validate } from '../src/middleware/validate.js';

async function withServer(runApp: Express, callback: (baseUrl: string) => Promise<void>): Promise<void> {
  const server = runApp.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No test server address');
    await callback(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

async function expectError(response: Response, status: number, code: string): Promise<void> {
  assert.equal(response.status, status);
  const payload: unknown = await response.json();
  const parsed = apiErrorResponseSchema.parse(payload);
  assert.equal(parsed.error.code, code);
  assert.equal(parsed.error.requestId, response.headers.get('x-request-id'));
  assert.match(parsed.error.requestId, /^req_[0-9a-f-]{36}$/);
}

test('API sends request IDs and one error envelope for readiness, unknown routes, malformed JSON, and oversized JSON', async () => {
  const app = createApp(readEnv({ MONGODB_URI: 'mongodb://127.0.0.1:27017/pindrop_test', JWT_SECRET: 'test-secret-with-at-least-32-characters' }));
  await withServer(app, async (baseUrl) => {
    const live = await fetch(`${baseUrl}/api/v1/health/live`, { headers: { 'X-Request-Id': 'client-supplied' } });
    assert.equal(live.status, 200);
    assert.deepEqual(await live.json(), { status: 'ok' });
    assert.notEqual(live.headers.get('x-request-id'), 'client-supplied');
    assert.equal(live.headers.get('x-content-type-options'), 'nosniff');

    await expectError(await fetch(`${baseUrl}/api/v1/health/ready`), 503, 'unavailable');
    await expectError(await fetch(`${baseUrl}/api/v1/missing`), 404, 'not_found');
    await expectError(await fetch(`${baseUrl}/api/v1/missing`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{invalid',
    }), 400, 'validation_error');
    await expectError(await fetch(`${baseUrl}/api/v1/missing`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'x'.repeat(70_000) }),
    }), 413, 'validation_error');
  });
});

test('validation middleware rejects unknown fields, normalizes accepted bodies, and hides server exception details', async () => {
  const testApp = express();
  testApp.use(requestId);
  testApp.use(express.json());
  testApp.post('/validated', validate(z.strictObject({ name: z.string().trim().min(1) }), 'body'), (request, response) => {
    response.json({ name: request.body.name });
  });
  testApp.get('/crash', () => { throw new Error('private token should not leak'); });
  testApp.use(notFound);
  testApp.use(errorHandler);

  await withServer(testApp, async (baseUrl) => {
    const valid = await fetch(`${baseUrl}/validated`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: '  Alex  ' }),
    });
    assert.equal(valid.status, 200);
    assert.deepEqual(await valid.json(), { name: 'Alex' });

    const invalid = await fetch(`${baseUrl}/validated`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Alex', 'secret-from-client': true }),
    });
    assert.equal(invalid.status, 400);
    const invalidBody: unknown = await invalid.json();
    const invalidPayload = apiErrorResponseSchema.parse(invalidBody);
    assert.equal(invalidPayload.error.code, 'validation_error');
    assert.equal(invalidPayload.error.requestId, invalid.headers.get('x-request-id'));
    assert.equal(JSON.stringify(invalidBody).includes('secret-from-client'), false);

    const crash = await fetch(`${baseUrl}/crash`);
    assert.equal(crash.status, 500);
    const payload: unknown = await crash.json();
    const parsed = apiErrorResponseSchema.parse(payload);
    assert.equal(parsed.error.code, 'internal_error');
    assert.equal(JSON.stringify(payload).includes('private token'), false);
  });
});

test('bounded fixed-window limiter returns Retry-After and resets after the window', async () => {
  let time = 1_000;
  const testApp = express();
  testApp.use(requestId);
  testApp.use(createRateLimiter({ max: 2, windowMs: 10_000, key: (request) => request.ip ?? 'unknown', now: () => time, capacity: 2 }));
  testApp.get('/limited', (_request, response) => { response.json({ status: 'ok' }); });
  testApp.use(notFound);
  testApp.use(errorHandler);

  await withServer(testApp, async (baseUrl) => {
    assert.equal((await fetch(`${baseUrl}/limited`)).status, 200);
    assert.equal((await fetch(`${baseUrl}/limited`)).status, 200);
    const limited = await fetch(`${baseUrl}/limited`);
    assert.equal(limited.headers.get('retry-after'), '10');
    await expectError(limited, 429, 'rate_limited');
    time = 11_000;
    assert.equal((await fetch(`${baseUrl}/limited`)).status, 200);
  });
});

test('rate limiter preserves active buckets when key capacity is reached', async () => {
  const testApp = express();
  testApp.use(requestId);
  testApp.use(createRateLimiter({
    max: 1,
    windowMs: 10_000,
    capacity: 1,
    key: (request) => request.header('x-test-key') ?? 'missing',
    now: () => 1_000,
  }));
  testApp.get('/limited', (_request, response) => { response.json({ status: 'ok' }); });
  testApp.use(errorHandler);

  await withServer(testApp, async (baseUrl) => {
    assert.equal((await fetch(`${baseUrl}/limited`, { headers: { 'x-test-key': 'first' } })).status, 200);
    await expectError(await fetch(`${baseUrl}/limited`, { headers: { 'x-test-key': 'second' } }), 429, 'rate_limited');
    await expectError(await fetch(`${baseUrl}/limited`, { headers: { 'x-test-key': 'first' } }), 429, 'rate_limited');
  });
});
