import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { Types } from 'mongoose';
import {
  apiErrorResponseSchema,
  projectResponseSchema,
  projectsListResponseSchema,
} from '@pindrop/shared';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { readEnv } from '../src/config/env.js';
import { signOwnerSession } from '../src/lib/session.js';
import { PinModel } from '../src/models/Pin.js';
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

test('project create, ownership, pagination, open counts, and archive lifecycle', async () => {
  const replica = await startTestReplicaSet();
  const env = readEnv({ APP_ORIGIN: origin, MONGODB_URI: replica.uri, JWT_SECRET: secret });
  await connectDatabase(replica.uri);
  const owner = await UserModel.create({ email: 'owner@example.com', passwordHash: 'test-hash' });
  const cookie = `pindrop_session=${await signOwnerSession(owner.id, secret)}`;
  const server = createApp(env).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No test server address');
    const base = `http://127.0.0.1:${address.port}/api/v1/projects`;
    const request = (path: string, method = 'GET', body?: unknown, requestOrigin = origin) => fetch(`${base}${path}`, {
      method,
      headers: {
        Cookie: cookie,
        Origin: requestOrigin,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const input = {
      name: 'Staging',
      siteUrl: 'https://stage.example.com:443/review',
      allowedDomains: ['https://stage.example.com:443', 'https://stage.example.com', 'http://localhost:3000'],
    };

    assert.equal(await errorCode(await fetch(base)), 'unauthenticated');
    assert.equal(await errorCode(await request('', 'POST', input, 'https://other.example.com')), 'forbidden');
    assert.equal(await ProjectModel.countDocuments(), 0);
    assert.equal(await errorCode(await request('', 'POST', { ...input, allowedDomains: ['http://localhost:3000'] })), 'validation_error');
    assert.equal(await errorCode(await request('', 'POST', { ...input, unexpected: true })), 'validation_error');

    const created = await request('', 'POST', input);
    assert.equal(created.status, 201);
    const first = projectResponseSchema.parse(await created.json()).project;
    assert.equal(first.siteUrl, 'https://stage.example.com/review');
    assert.deepEqual(first.allowedDomains, ['https://stage.example.com', 'http://localhost:3000']);
    assert.match(first.publicKey, /^pk_[A-Za-z0-9_-]{32}$/);
    assert.equal(first.openPinCount, 0);
    assert.equal(first.archivedAt, null);
    assert.equal(JSON.stringify(first).includes('reviewTokens'), false);

    const saved = await ProjectModel.findById(first.id);
    assert.ok(saved);
    assert.equal(saved.ownerId.toString(), owner.id);
    await PinModel.create({
      projectId: saved._id,
      pageUrl: 'https://stage.example.com/review',
      pageKey: 'https://stage.example.com/review',
      anchor: { selector: '#target', offsetX: 0.5, offsetY: 0.5, documentX: 10, documentY: 20, elementTag: 'button' },
      context: { viewport: { width: 1280, height: 800 }, userAgent: 'test', browser: 'test', device: 'desktop' },
      createdBy: { kind: 'guest', displayName: 'Client' },
    });
    assert.equal(projectResponseSchema.parse(await (await request(`/${first.id}`)).json()).project.openPinCount, 1);

    const second = projectResponseSchema.parse(await (await request('', 'POST', { ...input, name: 'Second' })).json()).project;
    const third = projectResponseSchema.parse(await (await request('', 'POST', { ...input, name: 'Third' })).json()).project;
    const pageOne = projectsListResponseSchema.parse(await (await request('?limit=2')).json());
    assert.deepEqual(pageOne.items.map((item) => item.id), [third.id, second.id]);
    assert.ok(pageOne.nextCursor);
    assert.equal(pageOne.items[0]?.openPinCount, 0);
    const pageTwo = projectsListResponseSchema.parse(await (await request(`?limit=2&cursor=${pageOne.nextCursor}`)).json());
    assert.deepEqual(pageTwo.items.map((item) => item.id), [first.id]);
    assert.equal(pageTwo.items[0]?.openPinCount, 1);
    assert.equal(pageTwo.nextCursor, null);
    assert.equal(await errorCode(await request('?cursor=garbage')), 'validation_error');
    assert.equal(await errorCode(await request('?extra=1')), 'validation_error');

    const otherOwnerProject = await ProjectModel.create({
      ownerId: new Types.ObjectId(),
      name: 'Other owner',
      siteUrl: input.siteUrl,
      allowedDomains: ['https://stage.example.com'],
      publicKey: 'pk_other_owner',
    });
    assert.equal(await errorCode(await request(`/${otherOwnerProject.id}`)), 'not_found');
    assert.equal(await errorCode(await request(`/${otherOwnerProject.id}`, 'PATCH', { name: 'Hijacked' })), 'not_found');
    assert.equal(await errorCode(await request(`/${new Types.ObjectId().toString()}`)), 'not_found');

    assert.equal(await errorCode(await request(`/${first.id}`, 'PATCH', { siteUrl: 'https://new.example.com/' })), 'validation_error');
    assert.equal(await errorCode(await request(`/${first.id}`, 'PATCH', {})), 'validation_error');
    assert.equal(await errorCode(await request(`/${first.id}`, 'PATCH', { archived: true }, 'https://other.example.com')), 'forbidden');
    const patched = projectResponseSchema.parse(await (await request(`/${first.id}`, 'PATCH', {
      name: 'Updated',
      siteUrl: 'https://new.example.com/path',
      allowedDomains: ['https://new.example.com'],
      archived: true,
    })).json()).project;
    assert.equal(patched.name, 'Updated');
    assert.ok(patched.archivedAt);
    assert.equal(patched.openPinCount, 1);
    assert.deepEqual(projectsListResponseSchema.parse(await (await request('')).json()).items.map((item) => item.id), [third.id, second.id]);
    assert.equal(projectsListResponseSchema.parse(await (await request('?includeArchived=true')).json()).items.length, 3);
    const unarchived = projectResponseSchema.parse(await (await request(`/${first.id}`, 'PATCH', { archived: false })).json()).project;
    assert.equal(unarchived.archivedAt, null);
    assert.equal(projectsListResponseSchema.parse(await (await request('')).json()).items.length, 3);

    let limited: Response | null = null;
    for (let attempt = 0; attempt < 121; attempt += 1) {
      const response = await request('', 'POST', {});
      if (response.status === 429) {
        limited = response;
        break;
      }
      assert.equal(await errorCode(response), 'validation_error');
    }
    assert.ok(limited);
    assert.equal(await errorCode(limited), 'rate_limited');
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await disconnectDatabase();
    await replica.stop();
  }
});
