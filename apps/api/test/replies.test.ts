import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { Types } from 'mongoose';
import {
  apiErrorResponseSchema,
  pinCreateBodySchema,
  pinDetailResponseSchema,
  replyCreateResponseSchema,
} from '@pindrop/shared';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { readEnv } from '../src/config/env.js';
import { signOwnerSession } from '../src/lib/session.js';
import { PinModel } from '../src/models/Pin.js';
import { ProjectModel } from '../src/models/Project.js';
import { ReplyModel } from '../src/models/Reply.js';
import { UserModel } from '../src/models/User.js';
import { createPinWithFirstReply } from '../src/services/pinService.js';
import { startTestReplicaSet } from './replica-set.js';

const origin = 'https://feedback.example.com';
const secret = 'test-session-secret-with-at-least-32-characters';

async function errorCode(response: Response): Promise<string> {
  const payload = apiErrorResponseSchema.parse(await response.json());
  assert.equal(payload.error.requestId, response.headers.get('x-request-id'));
  return payload.error.code;
}

test('first reply and owner replies commit atomically; failed writes roll back', async () => {
  const replica = await startTestReplicaSet();
  const env = readEnv({ APP_ORIGIN: origin, MONGODB_URI: replica.uri, JWT_SECRET: secret });
  await connectDatabase(replica.uri);
  const owner = await UserModel.create({ email: 'owner@example.com', passwordHash: 'test-hash' });
  const cookie = `pindrop_session=${await signOwnerSession(owner.id, secret)}`;
  const project = await ProjectModel.create({ ownerId: owner._id, name: 'Site', siteUrl: 'https://stage.example.com/', allowedDomains: ['https://stage.example.com'], publicKey: 'pk_replies_test' });
  const sibling = await ProjectModel.create({ ownerId: owner._id, name: 'Sibling', siteUrl: 'https://stage.example.com/', allowedDomains: ['https://stage.example.com'], publicKey: 'pk_replies_sibling' });
  const unowned = await ProjectModel.create({ ownerId: new Types.ObjectId(), name: 'Other', siteUrl: 'https://stage.example.com/', allowedDomains: ['https://stage.example.com'], publicKey: 'pk_replies_other' });
  const input = pinCreateBodySchema.parse({
    pageUrl: 'https://stage.example.com/pricing',
    anchor: { selector: '#cta', offsetX: 0.5, offsetY: 0.5, documentX: 100, documentY: 200, elementTag: 'button' },
    context: { viewport: { width: 1280, height: 800 }, userAgent: 'Test', browser: 'Browser', device: 'desktop', consoleErrors: [] },
    displayName: 'Client',
    body: 'First comment',
  });
  await assert.rejects(createPinWithFirstReply(project.id, { ...input, body: '' }));
  assert.equal(await PinModel.countDocuments({ projectId: project._id }), 0);
  assert.equal(await ReplyModel.countDocuments({ projectId: project._id }), 0);
  const created = await createPinWithFirstReply(project.id, input);
  assert.equal(created.pin.replyCount, 1);
  assert.equal(created.pin.firstReplyPreview, 'First comment');
  assert.equal(created.firstReply.body, 'First comment');
  assert.equal(created.firstReply.author.kind, 'guest');
  assert.equal((await PinModel.findById(created.pin.id))?.replyCount, 1);
  assert.equal(await ReplyModel.countDocuments({ pinId: created.pin.id }), 1);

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
    const detailPath = `/${project.id}/pins/${created.pin.id}`;
    const replyPath = `${detailPath}/replies`;
    const count = async () => (await PinModel.findById(created.pin.id))?.replyCount;
    assert.equal(await errorCode(await request(replyPath, 'POST', { body: 'No session' }, origin, false)), 'unauthenticated');
    assert.equal(await errorCode(await request(replyPath, 'POST', { body: 'Wrong site' }, 'https://evil.example.com')), 'forbidden');
    assert.equal(await errorCode(await request(replyPath, 'POST', { body: '  ' })), 'validation_error');
    assert.equal(await errorCode(await request(replyPath, 'POST', { body: 'bad\u0000control' })), 'validation_error');
    assert.equal(await errorCode(await request(replyPath, 'POST', { body: 'A'.repeat(3001) })), 'validation_error');
    assert.equal(await errorCode(await request(replyPath, 'POST', { body: 'Valid', unexpected: true })), 'validation_error');
    assert.equal(await count(), 1);

    const missing = new Types.ObjectId().toString();
    assert.equal(await errorCode(await request(`/${project.id}/pins/${missing}/replies`, 'POST', { body: 'Orphan' })), 'not_found');
    assert.equal(await ReplyModel.countDocuments({ pinId: missing }), 0);
    assert.equal(await errorCode(await request(`/${sibling.id}/pins/${created.pin.id}/replies`, 'POST', { body: 'Wrong project' })), 'not_found');
    assert.equal(await errorCode(await request(`/${unowned.id}/pins/${created.pin.id}/replies`, 'POST', { body: 'Unowned' })), 'not_found');
    assert.equal(await count(), 1);

    const markup = '<img src=x onerror=alert(1)>';
    const posted = await request(replyPath, 'POST', { body: `  ${markup}  ` });
    assert.equal(posted.status, 201);
    const ownerReply = replyCreateResponseSchema.parse(await posted.json()).reply;
    assert.equal(ownerReply.body, markup);
    assert.deepEqual(ownerReply.author, { kind: 'owner', displayName: 'Owner' });
    assert.equal(ownerReply.pinId, created.pin.id);
    assert.equal(await count(), 2);
    const parallel = await Promise.all([
      request(replyPath, 'POST', { body: 'Concurrent A' }),
      request(replyPath, 'POST', { body: 'Concurrent B' }),
    ]);
    assert.deepEqual(parallel.map((response) => response.status), [201, 201]);
    for (const response of parallel) replyCreateResponseSchema.parse(await response.json());
    assert.equal(await count(), 4);
    const detail = pinDetailResponseSchema.parse(await (await request(detailPath)).json());
    assert.equal(detail.pin.replyCount, 4);
    assert.equal(detail.pin.firstReplyPreview, 'First comment');
    assert.equal(detail.replies.length, 4);
    assert.deepEqual(detail.replies.map((reply) => reply.body).slice(0, 2), ['First comment', markup]);
    assert.equal(await ReplyModel.countDocuments({ pinId: created.pin.id }), 4);
    await ProjectModel.updateOne({ _id: project._id }, { $set: { archivedAt: new Date() } });
    assert.equal((await request(replyPath, 'POST', { body: 'Archived owner follow-up' })).status, 201);
    assert.equal(await count(), 5);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await disconnectDatabase();
    await replica.stop();
  }
});
