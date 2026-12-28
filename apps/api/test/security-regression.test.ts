import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import { Types } from 'mongoose';
import { apiErrorResponseSchema, authResponseSchema, pinCreateResponseSchema, pinDetailResponseSchema } from '@pindrop/shared';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { readEnv } from '../src/config/env.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { requestId } from '../src/middleware/requestId.js';
import { PinModel } from '../src/models/Pin.js';
import { ProjectModel } from '../src/models/Project.js';
import { ReplyModel } from '../src/models/Reply.js';
import { createReviewLink } from '../src/services/reviewLinkService.js';
import { startTestReplicaSet } from './replica-set.js';

const appOrigin = 'https://feedback.example.com';
const stageOrigin = 'https://stage.example.com';
const jwtSecret = 'test-session-secret-with-at-least-32-characters';

test('security regression covers isolation, origin spoofing, plain text, safe logs, and documented errors', async () => {
  const replica = await startTestReplicaSet();
  const env = readEnv({ APP_ORIGIN: appOrigin, MONGODB_URI: replica.uri, JWT_SECRET: jwtSecret });
  await connectDatabase(replica.uri);
  const server = createApp(env).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const seen = new Set<string>();
  const expectError = async (response: Response, status: number, code: string) => {
    assert.equal(response.status, status, await response.clone().text());
    const body = apiErrorResponseSchema.parse(await response.json());
    assert.equal(body.error.code, code);
    assert.equal(body.error.requestId, response.headers.get('x-request-id'));
    seen.add(body.error.code);
    return body;
  };
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No test server address');
    const base = `http://127.0.0.1:${address.port}/api/v1`;
    const json = (method: string, body: unknown, headers: Record<string, string>): RequestInit => ({
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

    await expectError(await fetch(`${base}/projects`), 401, 'unauthenticated');
    await expectError(await fetch(`${base}/auth/register`, json('POST', { email: 'owner@example.com', password: 'long secret password' }, {})), 403, 'forbidden');
    const registration = await fetch(`${base}/auth/register`, json('POST', { email: 'owner@example.com', password: 'long secret password' }, { Origin: appOrigin }));
    assert.equal(registration.status, 201);
    const cookie = registration.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie);
    await expectError(await fetch(`${base}/auth/register`, json('POST', { email: 'other@example.com', password: 'another long secret password' }, { Origin: appOrigin })), 409, 'registration_closed');
    await expectError(await fetch(`${base}/projects`, json('POST', { name: 'Site', siteUrl: `${stageOrigin}/`, allowedDomains: [stageOrigin] }, { Cookie: cookie })), 403, 'forbidden');
    await expectError(await fetch(`${base}/projects`, json('POST', { unknown: true }, { Origin: appOrigin, Cookie: cookie })), 400, 'validation_error');

    const owned = await ProjectModel.create({ ownerId: new Types.ObjectId(), name: 'Other owner', siteUrl: `${stageOrigin}/`, allowedDomains: [stageOrigin], publicKey: 'pk_security_unowned' });
    await expectError(await fetch(`${base}/projects/${owned.id}`, { headers: { Cookie: cookie } }), 404, 'not_found');
    await expectError(await fetch(`${base}/projects/${owned.id}`, json('PATCH', { name: 'Stolen' }, { Origin: appOrigin, Cookie: cookie })), 404, 'not_found');

    // Only one real owner exists; this project belongs to the registered owner.
    const actualOwner = await fetch(`${base}/auth/me`, { headers: { Cookie: cookie } });
    assert.equal(actualOwner.status, 200);
    const ownerId = authResponseSchema.parse(await actualOwner.json()).user.id;
    const project = await ProjectModel.create({ ownerId: new Types.ObjectId(ownerId), name: 'Review site', siteUrl: `${stageOrigin}/pricing`, allowedDomains: [stageOrigin], publicKey: 'pk_security_main' });
    const second = await ProjectModel.create({ ownerId: new Types.ObjectId(ownerId), name: 'Second site', siteUrl: `${stageOrigin}/`, allowedDomains: [stageOrigin], publicKey: 'pk_security_second' });
    const link = await createReviewLink(ownerId, project.id, { label: 'Reviewer', expiresInDays: 14 });
    const otherLink = await createReviewLink(ownerId, second.id, { label: 'Other', expiresInDays: 14 });
    const guest = (path: string, method = 'GET', body?: unknown, origin = stageOrigin, token = link.token) => fetch(`${base}/widget${path}`, {
      method,
      headers: {
        Origin: origin,
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const key = `key=${project.publicKey}`;
    const page = `${stageOrigin}/pricing`;
    const firstBody = '<img src=x onerror=alert(1)>';
    const pinInput = {
      pageUrl: page,
      anchor: { selector: '#cta', offsetX: 0.5, offsetY: 0.5, documentX: 10, documentY: 20, elementTag: 'button' },
      context: { viewport: { width: 1280, height: 800 }, userAgent: 'Test', browser: 'Test', device: 'desktop', consoleErrors: [] },
      displayName: 'Client',
      body: firstBody,
    };
    await expectError(await guest(`/bootstrap?${key}`, 'GET', undefined, 'https://stage.example.com.evil.test'), 403, 'origin_not_allowed');
    await expectError(await guest(`/bootstrap?${key}`, 'GET', undefined, stageOrigin, 'x'.repeat(43)), 401, 'invalid_review_token');
    await expectError(await guest(`/bootstrap?${key}`, 'GET', undefined, stageOrigin, otherLink.token), 401, 'invalid_review_token');
    const spoofed = await guest(`/pins?${key}`, 'POST', { ...pinInput, pageUrl: 'https://stage.example.com.evil.test/pricing' });
    await expectError(spoofed, 403, 'origin_not_allowed');
    assert.equal(await PinModel.countDocuments({ projectId: project._id }), 0);
    const createdResponse = await guest(`/pins?${key}`, 'POST', pinInput);
    assert.equal(createdResponse.status, 201);
    assert.match(createdResponse.headers.get('content-type') ?? '', /^application\/json/);
    const created = pinCreateResponseSchema.parse(await createdResponse.json());
    assert.equal(created.firstReply.body, firstBody);
    assert.equal((await ReplyModel.findOne({ pinId: created.pin.id }))?.body, firstBody);
    const pinPath = `/pins/${created.pin.id}`;
    await expectError(await guest(`${pinPath}?${key}&pageUrl=${encodeURIComponent(`${stageOrigin}/other`)}`), 404, 'not_found');
    await expectError(await guest(`${pinPath}?key=${second.publicKey}&pageUrl=${encodeURIComponent(page)}`, 'GET', undefined, stageOrigin, otherLink.token), 404, 'not_found');
    const scriptBody = '<script>alert(1)</script>';
    const replyResponse = await guest(`${pinPath}/replies?${key}`, 'POST', { pageUrl: page, displayName: 'Reviewer', body: scriptBody });
    assert.equal(replyResponse.status, 201);
    assert.match(replyResponse.headers.get('content-type') ?? '', /^application\/json/);
    const detailResponse = await guest(`${pinPath}?${key}&pageUrl=${encodeURIComponent(page)}`);
    assert.equal(detailResponse.status, 200);
    assert.match(detailResponse.headers.get('content-type') ?? '', /^application\/json/);
    const detail = pinDetailResponseSchema.parse(await detailResponse.json());
    assert.deepEqual(detail.replies.map((reply) => reply.body), [firstBody, scriptBody]);
    assert.equal((await ReplyModel.findOne({ pinId: created.pin.id, body: scriptBody }))?.body, scriptBody);
    await expectError(await guest(`${pinPath}/replies?${key}`, 'POST', { pageUrl: `${stageOrigin}/other`, displayName: 'Reviewer', body: 'Spoofed' }), 404, 'not_found');
    assert.equal(await ReplyModel.countDocuments({ pinId: created.pin.id }), 2);

    await ProjectModel.updateOne({ _id: project._id }, { $set: { archivedAt: new Date() } });
    await expectError(await fetch(`${base}/projects/${project.id}/review-links`, json('POST', { label: 'Archived' }, { Origin: appOrigin, Cookie: cookie })), 409, 'conflict');
    const archived = await guest(`/bootstrap?${key}`);
    await expectError(archived, 404, 'not_found');
    assert.equal(archived.headers.get('access-control-allow-origin'), null);

    // The auth limiter is process local and shared by register and login routes.
    let limited = false;
    for (let attempt = 0; attempt < 11; attempt += 1) {
      const response = await fetch(`${base}/auth/login`, json('POST', {}, { Origin: appOrigin }));
      if (response.status === 429) {
        await expectError(response, 429, 'rate_limited');
        assert.ok(Number(response.headers.get('retry-after')) > 0);
        limited = true;
        break;
      }
      await expectError(response, 400, 'validation_error');
    }
    assert.equal(limited, true);

    await disconnectDatabase();
    await expectError(await fetch(`${base}/health/ready`), 503, 'unavailable');

    const privateMarker = `private-${link.token}`;
    const logEntries: string[] = [];
    const originalError = console.error;
    const probe = express();
    probe.use(requestId);
    probe.get('/crash', () => { throw new Error(privateMarker); });
    probe.use(errorHandler);
    const probeServer = probe.listen(0, '127.0.0.1');
    await once(probeServer, 'listening');
    try {
      console.error = (...args: unknown[]) => { logEntries.push(args.map(String).join(' ')); };
      const probeAddress = probeServer.address();
      if (!probeAddress || typeof probeAddress === 'string') throw new Error('No probe address');
      const response = await fetch(`http://127.0.0.1:${probeAddress.port}/crash?pindrop_token=${link.token}`, {
        headers: { Authorization: `Bearer ${link.token}`, Cookie: `pindrop_session=${link.token}` },
      });
      await expectError(response, 500, 'internal_error');
      assert.equal(logEntries.length, 1);
      const event: unknown = JSON.parse(logEntries[0]!);
      assert.ok(event !== null && typeof event === 'object');
      assert.deepEqual(Object.keys(event).sort(), ['code', 'event', 'requestId', 'status']);
      assert.equal(JSON.stringify(logEntries).includes(link.token), false);
      assert.equal(JSON.stringify(logEntries).includes(privateMarker), false);
    } finally {
      console.error = originalError;
      await new Promise<void>((resolve, reject) => probeServer.close((error) => error ? reject(error) : resolve()));
    }

    assert.deepEqual([...seen].sort(), [
      'conflict', 'forbidden', 'internal_error', 'invalid_review_token', 'not_found',
      'origin_not_allowed', 'rate_limited', 'registration_closed', 'unauthenticated',
      'unavailable', 'validation_error',
    ]);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await disconnectDatabase();
    await replica.stop();
  }
});
