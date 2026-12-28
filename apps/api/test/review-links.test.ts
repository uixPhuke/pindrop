import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { Types } from 'mongoose';
import {
  apiErrorResponseSchema,
  reviewLinkCreateResponseSchema,
  reviewLinksListResponseSchema,
} from '@pindrop/shared';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { readEnv } from '../src/config/env.js';
import { signOwnerSession } from '../src/lib/session.js';
import { ProjectModel } from '../src/models/Project.js';
import { UserModel } from '../src/models/User.js';
import { startTestReplicaSet } from './replica-set.js';

const origin = 'https://feedback.example.com';
const secret = 'test-session-secret-with-at-least-32-characters';

async function errorCode(response: Response): Promise<string> {
  const payload = apiErrorResponseSchema.parse(await response.json());
  assert.equal(payload.error.requestId, response.headers.get('x-request-id'));
  return payload.error.code;
}

test('review links store only hashes, enforce an atomic active cap, and revoke by owner', async () => {
  const replica = await startTestReplicaSet();
  const env = readEnv({ APP_ORIGIN: origin, MONGODB_URI: replica.uri, JWT_SECRET: secret });
  await connectDatabase(replica.uri);
  const owner = await UserModel.create({ email: 'owner@example.com', passwordHash: 'test-hash' });
  const cookie = `pindrop_session=${await signOwnerSession(owner.id, secret)}`;
  const project = await ProjectModel.create({
    ownerId: owner._id,
    name: 'Staging',
    siteUrl: 'https://stage.example.com/review?view=client',
    allowedDomains: ['https://stage.example.com'],
    publicKey: 'pk_review_links_test',
  });
  const other = await ProjectModel.create({
    ownerId: new Types.ObjectId(),
    name: 'Other',
    siteUrl: 'https://other.example.com/',
    allowedDomains: ['https://other.example.com'],
    publicKey: 'pk_other_review_links',
  });
  const server = createApp(env).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No test server address');
    const base = `http://127.0.0.1:${address.port}/api/v1/projects`;
    const request = (path: string, method = 'GET', body?: unknown, requestOrigin = origin, includeCookie = true) => fetch(`${base}${path}`, {
      method,
      headers: {
        Origin: requestOrigin,
        ...(includeCookie ? { Cookie: cookie } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const path = `/${project.id}/review-links`;

    assert.equal(await errorCode(await request(path, 'GET', undefined, origin, false)), 'unauthenticated');
    assert.equal(await errorCode(await request(path, 'POST', { label: 'Client' }, 'https://evil.example.com')), 'forbidden');
    assert.equal(await errorCode(await request(path, 'POST', { label: 'Client', expiresInDays: 0 })), 'validation_error');
    assert.equal(await errorCode(await request(path, 'POST', { label: 'Client', expiresInDays: 31 })), 'validation_error');
    assert.equal(await errorCode(await request(path, 'POST', { label: 'Client', unexpected: true })), 'validation_error');
    assert.equal(await errorCode(await request(`/${other.id}/review-links`)), 'not_found');
    assert.equal(await errorCode(await request(`/${other.id}/review-links`, 'POST', { label: 'Stolen' })), 'not_found');

    const createdResponse = await request(path, 'POST', { label: ' Client ' });
    assert.equal(createdResponse.status, 201);
    const created = reviewLinkCreateResponseSchema.parse(await createdResponse.json());
    assert.equal(created.link.label, 'Client');
    assert.match(created.token, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(new URL(created.reviewUrl).searchParams.get('pindrop_token'), created.token);
    assert.equal(new URL(created.reviewUrl).searchParams.get('view'), 'client');
    assert.ok(new Date(created.link.expiresAt).getTime() - new Date(created.link.createdAt).getTime() >= 14 * 86_400_000 - 1_000);
    const stored = await ProjectModel.findById(project.id);
    assert.ok(stored);
    assert.equal(stored.reviewTokens.length, 1);
    assert.equal(stored.reviewTokens[0]?.tokenHash, createHash('sha256').update(created.token).digest('hex'));
    assert.equal(JSON.stringify(stored.reviewTokens).includes(created.token), false);
    const list = reviewLinksListResponseSchema.parse(await (await request(path)).json());
    assert.deepEqual(list.items, [created.link]);
    assert.equal(JSON.stringify(list).includes(created.token), false);

    const concurrent = await Promise.all(Array.from({ length: 21 }, (_, index) =>
      request(path, 'POST', { label: `Reviewer ${index}`, expiresInDays: index === 0 ? 30 : 1 })));
    assert.deepEqual(
      concurrent.map((response) => response.status).sort((left, right) => left - right),
      [...Array<number>(19).fill(201), 409, 409],
    );
    for (const response of concurrent.filter((item) => item.status === 409)) {
      assert.equal(await errorCode(response), 'conflict');
    }
    const successes = await Promise.all(concurrent.filter((item) => item.status === 201)
      .map(async (response) => reviewLinkCreateResponseSchema.parse(await response.json())));
    const thirtyDay = successes.find((item) => item.link.label === 'Reviewer 0');
    assert.ok(thirtyDay);
    assert.equal(new Date(thirtyDay.link.expiresAt).getTime() - new Date(thirtyDay.link.createdAt).getTime(), 30 * 86_400_000);
    const full = await ProjectModel.findById(project.id);
    assert.ok(full);
    assert.equal(full.reviewTokens.filter((link) => !link.revokedAt && link.expiresAt > new Date()).length, 20);
    const expiredId = full.reviewTokens.find((link) => link.label === 'Reviewer 0')?.id;
    assert.ok(expiredId);

    const revoked = await request(`${path}/${created.link.id}`, 'DELETE');
    assert.equal(revoked.status, 204);
    assert.equal(await revoked.text(), '');
    assert.equal((await request(`${path}/${created.link.id}`, 'DELETE')).status, 204);
    const afterRevoke = reviewLinksListResponseSchema.parse(await (await request(path)).json());
    assert.ok(afterRevoke.items.find((item) => item.id === created.link.id)?.revokedAt);
    assert.equal((await request(path, 'POST', { label: 'Replacement' })).status, 201);
    await ProjectModel.updateOne(
      { _id: project._id, 'reviewTokens.id': expiredId },
      { $set: { 'reviewTokens.$.expiresAt': new Date(Date.now() - 91 * 86_400_000) } },
    );
    assert.equal((await request(path, 'POST', { label: 'After expiry' })).status, 201);
    const pruned = await ProjectModel.findById(project.id);
    assert.ok(pruned);
    assert.equal(pruned.reviewTokens.some((link) => link.id.equals(expiredId)), false);
    assert.equal(await errorCode(await request(`${path}/${new Types.ObjectId().toString()}`, 'DELETE')), 'not_found');
    assert.equal(await errorCode(await request(`/${other.id}/review-links/${created.link.id}`, 'DELETE')), 'not_found');
    assert.equal(await errorCode(await request(`${path}/${created.link.id}`, 'DELETE', undefined, 'https://evil.example.com')), 'forbidden');

    await ProjectModel.updateOne({ _id: project._id }, { $set: { archivedAt: new Date() } });
    assert.equal(await errorCode(await request(path, 'POST', { label: 'Archived' })), 'conflict');
    assert.equal((await request(`${path}/${created.link.id}`, 'DELETE')).status, 204);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await disconnectDatabase();
    await replica.stop();
  }
});
