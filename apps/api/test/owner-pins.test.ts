import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { Types } from 'mongoose';
import {
  apiErrorResponseSchema,
  ownerPinsListResponseSchema,
  pinDetailResponseSchema,
  pinResponseSchema,
  projectResponseSchema,
} from '@pindrop/shared';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { readEnv } from '../src/config/env.js';
import { signOwnerSession } from '../src/lib/session.js';
import { PinModel } from '../src/models/Pin.js';
import { ProjectModel } from '../src/models/Project.js';
import { ReplyModel } from '../src/models/Reply.js';
import { UserModel } from '../src/models/User.js';
import { startTestReplicaSet } from './replica-set.js';

const origin = 'https://feedback.example.com';
const secret = 'test-session-secret-with-at-least-32-characters';

async function errorCode(response: Response): Promise<string> {
  const payload = apiErrorResponseSchema.parse(await response.json());
  assert.equal(payload.error.requestId, response.headers.get('x-request-id'));
  return payload.error.code;
}

test('owner pin list, detail, filters, cursor, status, and isolation', async () => {
  const replica = await startTestReplicaSet();
  const env = readEnv({ APP_ORIGIN: origin, MONGODB_URI: replica.uri, JWT_SECRET: secret });
  await connectDatabase(replica.uri);
  const owner = await UserModel.create({ email: 'owner@example.com', passwordHash: 'test-hash' });
  const cookie = `pindrop_session=${await signOwnerSession(owner.id, secret)}`;
  const project = await ProjectModel.create({ ownerId: owner._id, name: 'Site', siteUrl: 'https://stage.example.com/', allowedDomains: ['https://stage.example.com'], publicKey: 'pk_owner_pins' });
  const sibling = await ProjectModel.create({ ownerId: owner._id, name: 'Sibling', siteUrl: 'https://stage.example.com/', allowedDomains: ['https://stage.example.com'], publicKey: 'pk_owner_pins_sibling' });
  const unowned = await ProjectModel.create({ ownerId: new Types.ObjectId(), name: 'Unowned', siteUrl: 'https://stage.example.com/', allowedDomains: ['https://stage.example.com'], publicKey: 'pk_owner_pins_unowned' });
  const baseTime = Date.parse('2026-01-01T00:00:00.000Z');
  const makePin = async (projectId: Types.ObjectId, path: string, status: 'open' | 'in_progress' | 'resolved', device: 'desktop' | 'mobile', order: number, selector = '#target') => PinModel.create({
    projectId,
    pageUrl: `https://stage.example.com${path}`,
    pageKey: `https://stage.example.com${path}`,
    status,
    anchor: { selector, offsetX: 0.25, offsetY: 0.75, documentX: 100, documentY: 200, elementTag: 'button' },
    context: { viewport: { width: 375, height: 800 }, userAgent: 'Sensitive user agent', browser: 'Browser', device, consoleErrors: [{ message: 'Private error', at: new Date(baseTime) }] },
    createdBy: { kind: 'guest', displayName: 'Client' },
    replyCount: order === 1 ? 2 : 1,
    createdAt: new Date(baseTime + (order === 4 ? 3 : order) * 1000),
    updatedAt: new Date(baseTime + (order === 4 ? 3 : order) * 1000),
  });
  const pricing = await makePin(project._id, '/pricing', 'open', 'mobile', 1, '');
  const detail = await makePin(project._id, '/pricing/details', 'in_progress', 'desktop', 2);
  const about = await makePin(project._id, '/about', 'resolved', 'desktop', 3);
  const special = await makePin(project._id, '/cost+value', 'open', 'desktop', 4);
  const siblingPin = await makePin(sibling._id, '/pricing', 'open', 'mobile', 5);
  const unownedPin = await makePin(unowned._id, '/pricing', 'open', 'mobile', 6);
  for (const pin of [pricing, detail, about, special, siblingPin, unownedPin]) {
    await ReplyModel.create({
      projectId: pin.projectId,
      pinId: pin._id,
      author: { kind: 'guest', displayName: 'Client' },
      body: pin.id === pricing.id ? 'A'.repeat(200) : `First for ${pin.id}`,
      createdAt: new Date(baseTime + 1000),
    });
  }
  await ReplyModel.create({ projectId: project._id, pinId: pricing._id, author: { kind: 'owner', displayName: 'Owner' }, body: 'Second reply', createdAt: new Date(baseTime + 2000) });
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
    const path = `/${project.id}/pins`;
    assert.equal(await errorCode(await request(path, 'GET', undefined, origin, false)), 'unauthenticated');
    assert.equal(await errorCode(await request(`/${unowned.id}/pins`)), 'not_found');
    assert.equal(await errorCode(await request(`/${unowned.id}/pins/${unownedPin.id}`)), 'not_found');
    assert.equal(await errorCode(await request(`/${unowned.id}/pins/${unownedPin.id}`, 'PATCH', { status: 'resolved' })), 'not_found');
    assert.equal(await errorCode(await request(`${path}/${siblingPin.id}`)), 'not_found');
    assert.equal(await errorCode(await request(`${path}/${unownedPin.id}`)), 'not_found');

    const firstPageResponse = await request(`${path}?limit=2`);
    assert.equal(firstPageResponse.status, 200, await firstPageResponse.clone().text());
    const firstPage = ownerPinsListResponseSchema.parse(await firstPageResponse.json());
    assert.deepEqual(firstPage.items.map((pin) => pin.id), [special.id, about.id]);
    assert.ok(firstPage.nextCursor);
    assert.equal(firstPage.items[0]?.firstReplyPreview, `First for ${special.id}`);
    assert.equal(JSON.stringify(firstPage).includes('Private error'), false);
    assert.equal(JSON.stringify(firstPage).includes('Sensitive user agent'), false);
    const secondPage = ownerPinsListResponseSchema.parse(await (await request(`${path}?limit=2&cursor=${firstPage.nextCursor}`)).json());
    assert.deepEqual(secondPage.items.map((pin) => pin.id), [detail.id, pricing.id]);
    assert.equal(secondPage.items[1]?.firstReplyPreview, 'A'.repeat(160));
    assert.equal(secondPage.nextCursor, null);
    assert.deepEqual(ownerPinsListResponseSchema.parse(await (await request(`${path}?status=open`)).json()).items.map((pin) => pin.id), [special.id, pricing.id]);
    assert.deepEqual(ownerPinsListResponseSchema.parse(await (await request(`${path}?device=mobile`)).json()).items.map((pin) => pin.id), [pricing.id]);
    assert.deepEqual(ownerPinsListResponseSchema.parse(await (await request(`${path}?pagePath=/pricing`)).json()).items.map((pin) => pin.id), [detail.id, pricing.id]);
    assert.deepEqual(ownerPinsListResponseSchema.parse(await (await request(`${path}?pagePath=/cost%2Bvalue`)).json()).items.map((pin) => pin.id), [special.id]);
    assert.deepEqual(ownerPinsListResponseSchema.parse(await (await request(`${path}?status=open&device=mobile&pagePath=/pricing`)).json()).items.map((pin) => pin.id), [pricing.id]);
    for (const query of ['?status=invalid', '?pagePath=pricing', '?pagePath=/pricing%3Fx', '?cursor=garbage', '?unknown=x']) {
      assert.equal(await errorCode(await request(`${path}${query}`)), 'validation_error');
    }

    const pinDetail = pinDetailResponseSchema.parse(await (await request(`${path}/${pricing.id}`)).json());
    assert.equal(pinDetail.pin.anchor.selector, '');
    assert.equal(pinDetail.pin.context.userAgent, 'Sensitive user agent');
    assert.equal(pinDetail.pin.context.consoleErrors[0]?.message, 'Private error');
    assert.deepEqual(pinDetail.replies.map((reply) => reply.body), ['A'.repeat(200), 'Second reply']);
    assert.equal(pinDetail.pin.firstReplyPreview, 'A'.repeat(160));
    assert.equal(await errorCode(await request(`${path}/${new Types.ObjectId().toString()}`)), 'not_found');
    assert.equal(await errorCode(await request(`${path}/invalid`)), 'validation_error');

    assert.equal(await errorCode(await request(`${path}/${pricing.id}`, 'PATCH', { status: 'invalid' })), 'validation_error');
    assert.equal(await errorCode(await request(`${path}/${pricing.id}`, 'PATCH', { status: 'resolved', extra: true })), 'validation_error');
    assert.equal(await errorCode(await request(`${path}/${pricing.id}`, 'PATCH', { status: 'resolved' }, 'https://evil.example.com')), 'forbidden');
    for (const status of ['in_progress', 'resolved', 'open'] as const) {
      const changed = pinResponseSchema.parse(await (await request(`${path}/${pricing.id}`, 'PATCH', { status })).json());
      assert.equal(changed.pin.status, status);
      assert.equal(changed.pin.firstReplyPreview, 'A'.repeat(160));
    }
    assert.equal(projectResponseSchema.parse(await (await request(`/${project.id}`)).json()).project.openPinCount, 2);
    assert.equal((await PinModel.findById(pricing.id))?.status, 'open');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await disconnectDatabase();
    await replica.stop();
  }
});
