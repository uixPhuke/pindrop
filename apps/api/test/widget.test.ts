import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import {
  apiErrorResponseSchema,
  pinCreateResponseSchema,
  pinDetailResponseSchema,
  replyCreateResponseSchema,
  widgetBootstrapResponseSchema,
  widgetPinsListResponseSchema,
} from '@pindrop/shared';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { readEnv } from '../src/config/env.js';
import { PinModel } from '../src/models/Pin.js';
import { ProjectModel } from '../src/models/Project.js';
import { ReplyModel } from '../src/models/Reply.js';
import { UserModel } from '../src/models/User.js';
import { createReviewLink } from '../src/services/reviewLinkService.js';
import { startTestReplicaSet } from './replica-set.js';

const origin = 'https://stage.example.com';
const secret = 'test-session-secret-with-at-least-32-characters';

async function errorCode(response: Response): Promise<string> {
  const payload = apiErrorResponseSchema.parse(await response.json());
  assert.equal(payload.error.requestId, response.headers.get('x-request-id'));
  return payload.error.code;
}

test('guest feedback is page scoped, transactional, validated, and rate limited', async () => {
  const replica = await startTestReplicaSet();
  const env = readEnv({ APP_ORIGIN: 'https://feedback.example.com', MONGODB_URI: replica.uri, JWT_SECRET: secret });
  await connectDatabase(replica.uri);
  const owner = await UserModel.create({ email: 'owner@example.com', passwordHash: 'test-hash' });
  const project = await ProjectModel.create({ ownerId: owner._id, name: 'Stage', siteUrl: `${origin}/pricing`, allowedDomains: [origin], publicKey: 'pk_widget_flow' });
  const otherProject = await ProjectModel.create({ ownerId: owner._id, name: 'Other', siteUrl: `${origin}/`, allowedDomains: [origin], publicKey: 'pk_widget_other' });
  const link = await createReviewLink(owner.id, project.id, { label: 'Client', expiresInDays: 14 });
  const otherLink = await createReviewLink(owner.id, otherProject.id, { label: 'Other', expiresInDays: 14 });
  const server = createApp(env).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No test server address');
    const base = `http://127.0.0.1:${address.port}/api/v1/widget`;
    const key = `key=${project.publicKey}`;
    const request = (path: string, method = 'GET', body?: unknown, requestOrigin = origin, token = link.token) => fetch(`${base}${path}`, {
      method,
      headers: {
        Origin: requestOrigin,
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const page = `${origin}/pricing`;
    const pageQuery = `pageUrl=${encodeURIComponent(page)}`;
    const input = {
      pageUrl: page,
      anchor: { selector: '#cta', offsetX: 0.4, offsetY: 0.6, documentX: 300, documentY: 500, elementTag: 'button' },
      context: { viewport: { width: 390, height: 844 }, userAgent: 'Test mobile', browser: 'Test browser', device: 'mobile', consoleErrors: [{ message: 'Sample error', at: new Date().toISOString() }] },
      displayName: ' Client ',
      body: ' First comment ',
    };

    const boot = await request(`/bootstrap?${key}`);
    assert.equal(boot.status, 200);
    assert.deepEqual(widgetBootstrapResponseSchema.parse(await boot.json()), {
      project: { name: 'Stage', publicKey: project.publicKey }, pageScope: 'origin-path',
    });
    assert.ok((await ProjectModel.findById(project.id))?.lastWidgetSeenAt);
    const createdResponse = await request(`/pins?${key}`, 'POST', input);
    assert.equal(createdResponse.status, 201, await createdResponse.clone().text());
    const created = pinCreateResponseSchema.parse(await createdResponse.json());
    assert.equal(created.pin.pageUrl, page);
    assert.equal(created.pin.replyCount, 1);
    assert.equal(created.pin.firstReplyPreview, 'First comment');
    assert.equal(created.firstReply.body, 'First comment');
    assert.equal(created.firstReply.author.displayName, 'Client');
    assert.equal(created.pin.context.consoleErrors[0]?.message, 'Sample error');
    assert.equal((await PinModel.findById(created.pin.id))?.pageKey, page);
    assert.equal(await ReplyModel.countDocuments({ pinId: created.pin.id }), 1);

    const second = pinCreateResponseSchema.parse(await (await request(`/pins?${key}`, 'POST', { ...input, body: 'Second pin' })).json());
    const third = pinCreateResponseSchema.parse(await (await request(`/pins?${key}`, 'POST', { ...input, pageUrl: `${origin}/about`, body: 'Other page' })).json());
    const normalized = pinCreateResponseSchema.parse(await (await request(`/pins?${key}`, 'POST', { ...input, pageUrl: `${origin}/draft/../about`, body: 'Normalized path' })).json());
    assert.equal(normalized.pin.pageUrl, `${origin}/about`);
    const otherProjectPin = pinCreateResponseSchema.parse(await (await request(`/pins?key=${otherProject.publicKey}`, 'POST', input, origin, otherLink.token)).json());
    const firstPage = widgetPinsListResponseSchema.parse(await (await request(`/pins?${key}&${pageQuery}&limit=1`)).json());
    assert.deepEqual(firstPage.items.map((pin) => pin.id), [second.pin.id]);
    assert.ok(firstPage.nextCursor);
    const nextPage = widgetPinsListResponseSchema.parse(await (await request(`/pins?${key}&${pageQuery}&limit=1&cursor=${firstPage.nextCursor}`)).json());
    assert.deepEqual(nextPage.items.map((pin) => pin.id), [created.pin.id]);
    assert.equal(nextPage.nextCursor, null);
    assert.equal(JSON.stringify(firstPage).includes('Sample error'), false);
    assert.equal(JSON.stringify(firstPage).includes('Test mobile'), false);
    assert.deepEqual(widgetPinsListResponseSchema.parse(await (await request(`/pins?${key}&pageUrl=${encodeURIComponent(`${origin}/about`)}`)).json()).items.map((pin) => pin.id), [normalized.pin.id, third.pin.id]);
    assert.deepEqual(widgetPinsListResponseSchema.parse(await (await request(`/pins?${key}&pageUrl=${encodeURIComponent(`${origin}/nothing`)}`)).json()).items, []);

    const detailPath = `/pins/${created.pin.id}`;
    const detail = pinDetailResponseSchema.parse(await (await request(`${detailPath}?${key}&${pageQuery}`)).json());
    assert.equal(detail.pin.id, created.pin.id);
    assert.equal(detail.replies.length, 1);
    assert.equal(await errorCode(await request(`${detailPath}?${key}&pageUrl=${encodeURIComponent(`${origin}/about`)}`)), 'not_found');
    assert.equal(await errorCode(await request(`/pins/${otherProjectPin.pin.id}?${key}&${pageQuery}`)), 'not_found');
    assert.equal(await errorCode(await request(`${detailPath}?key=${otherProject.publicKey}&${pageQuery}`, 'GET', undefined, origin, otherLink.token)), 'not_found');

    const replyPath = `${detailPath}/replies?${key}`;
    const replyResponse = await request(replyPath, 'POST', { pageUrl: page, displayName: ' Reviewer ', body: ' Follow-up ' });
    assert.equal(replyResponse.status, 201);
    const reply = replyCreateResponseSchema.parse(await replyResponse.json()).reply;
    assert.equal(reply.body, 'Follow-up');
    assert.deepEqual(reply.author, { kind: 'guest', displayName: 'Reviewer' });
    assert.equal((await PinModel.findById(created.pin.id))?.replyCount, 2);
    const afterReply = pinDetailResponseSchema.parse(await (await request(`${detailPath}?${key}&${pageQuery}`)).json());
    assert.deepEqual(afterReply.replies.map((entry) => entry.body), ['First comment', 'Follow-up']);
    assert.equal(afterReply.pin.replyCount, 2);

    const replyCountBefore = await ReplyModel.countDocuments({ projectId: project._id });
    for (const response of [
      await request(`/pins?${key}`, 'POST', { ...input, pageUrl: 'https://evil.example.com/pricing' }),
      await request(`/pins?${key}`, 'POST', { ...input, pageUrl: `${page}?pindrop_token=secret` }),
      await request(`/pins?${key}`, 'POST', { ...input, anchor: { ...input.anchor, offsetX: 2 } }),
      await request(`/pins?${key}`, 'POST', { ...input, context: { ...input.context, consoleErrors: Array(11).fill({ message: 'x', at: new Date().toISOString() }) } }),
      await request(`/pins?${key}`, 'POST', { ...input, extra: true }),
      await request(replyPath, 'POST', { pageUrl: `${origin}/about`, displayName: 'Client', body: 'Wrong page' }),
      await request(`/pins/${otherProjectPin.pin.id}/replies?${key}`, 'POST', { pageUrl: page, displayName: 'Client', body: 'Wrong project' }),
    ]) {
      assert.ok([400, 403, 404].includes(response.status));
      assert.ok(['validation_error', 'origin_not_allowed', 'not_found'].includes(await errorCode(response)));
    }
    assert.equal(await ReplyModel.countDocuments({ projectId: project._id }), replyCountBefore);
    assert.equal(await errorCode(await request(`/pins?${key}&pageUrl=${encodeURIComponent('https://evil.example.com/pricing')}`)), 'origin_not_allowed');
    assert.equal(await errorCode(await request(`${detailPath}?${key}&pageUrl=${encodeURIComponent(`${page}?x=1`)}`)), 'validation_error');
    assert.equal(await errorCode(await request(`/pins?${key}&${pageQuery}&cursor=garbage`)), 'validation_error');

    let limited = false;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const response = await request(`/pins?${key}`, 'POST', {});
      if (response.status === 429) {
        assert.equal(await errorCode(response), 'rate_limited');
        assert.ok(Number(response.headers.get('retry-after')) > 0);
        limited = true;
        break;
      }
      assert.equal(await errorCode(response), 'validation_error');
    }
    assert.equal(limited, true);

    let readLimited = false;
    for (let attempt = 0; attempt < 121; attempt += 1) {
      const response = await request(`/bootstrap?${key}`);
      if (response.status === 429) {
        assert.equal(await errorCode(response), 'rate_limited');
        readLimited = true;
        break;
      }
      assert.equal(response.status, 200);
    }
    assert.equal(readLimited, true);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await disconnectDatabase();
    await replica.stop();
  }
});
