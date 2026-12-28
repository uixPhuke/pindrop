import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import {
  apiErrorResponseSchema,
  widgetBootstrapResponseSchema,
} from '@pindrop/shared';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { readEnv } from '../src/config/env.js';
import { signOwnerSession } from '../src/lib/session.js';
import { errorHandler, notFound } from '../src/middleware/errorHandler.js';
import { guestContext, requireGuest } from '../src/middleware/guestAuth.js';
import { requestId } from '../src/middleware/requestId.js';
import { widgetCors } from '../src/middleware/widgetCors.js';
import { ProjectModel } from '../src/models/Project.js';
import { UserModel } from '../src/models/User.js';
import { createReviewLink, revokeReviewLink } from '../src/services/reviewLinkService.js';
import { startTestReplicaSet } from './replica-set.js';

const origin = 'https://feedback.example.com';
const secret = 'test-session-secret-with-at-least-32-characters';

async function errorCode(response: Response): Promise<string> {
  const payload = apiErrorResponseSchema.parse(await response.json());
  assert.equal(payload.error.requestId, response.headers.get('x-request-id'));
  return payload.error.code;
}

test('widget CORS and guest bearer checks are project and origin scoped', async () => {
  const replica = await startTestReplicaSet();
  const env = readEnv({ APP_ORIGIN: origin, MONGODB_URI: replica.uri, JWT_SECRET: secret });
  await connectDatabase(replica.uri);
  const owner = await UserModel.create({ email: 'owner@example.com', passwordHash: 'test-hash' });
  const ownerCookie = `pindrop_session=${await signOwnerSession(owner.id, secret)}`;
  const project = await ProjectModel.create({
    ownerId: owner._id,
    name: 'Review site',
    siteUrl: 'https://stage.example.com/',
    allowedDomains: ['https://stage.example.com', 'http://localhost:5173'],
    publicKey: 'pk_guest_auth_test',
  });
  const other = await ProjectModel.create({
    ownerId: owner._id,
    name: 'Other site',
    siteUrl: 'https://other.example.com/',
    allowedDomains: ['https://other.example.com'],
    publicKey: 'pk_other_guest_auth',
  });
  const link = await createReviewLink(owner.id, project.id, { label: 'Client', expiresInDays: 14 });
  const otherLink = await createReviewLink(owner.id, other.id, { label: 'Other', expiresInDays: 14 });
  const appServer = createApp(env).listen(0, '127.0.0.1');
  await once(appServer, 'listening');
  const probe = express();
  probe.use(requestId);
  probe.use('/widget', widgetCors, requireGuest);
  probe.get('/widget/probe', (_request, response) => response.json({ guest: guestContext(response.locals.guest) }));
  probe.use(notFound);
  probe.use(errorHandler);
  const probeServer = probe.listen(0, '127.0.0.1');
  await once(probeServer, 'listening');
  try {
    const address = appServer.address();
    const probeAddress = probeServer.address();
    if (!address || typeof address === 'string' || !probeAddress || typeof probeAddress === 'string') throw new Error('No test server address');
    const base = `http://127.0.0.1:${address.port}/api/v1/widget/bootstrap`;
    const url = `${base}?key=${project.publicKey}`;
    const preflight = (target: string, requestOrigin?: string, method = 'GET', headers = 'authorization, content-type') => fetch(target, {
      method: 'OPTIONS',
      headers: {
        ...(requestOrigin === undefined ? {} : { Origin: requestOrigin }),
        'Access-Control-Request-Method': method,
        'Access-Control-Request-Headers': headers,
      },
    });
    const get = (target: string, requestOrigin = 'https://stage.example.com', token?: string, cookie?: string) => fetch(target, {
      headers: {
        Origin: requestOrigin,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
    });

    const allowed = await preflight(url, 'https://stage.example.com');
    assert.equal(allowed.status, 204);
    assert.equal(await allowed.text(), '');
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://stage.example.com');
    assert.equal(allowed.headers.get('access-control-allow-methods'), 'GET, POST, OPTIONS');
    assert.equal(allowed.headers.get('access-control-allow-headers'), 'Authorization, Content-Type');
    assert.equal(allowed.headers.get('access-control-allow-credentials'), null);
    assert.equal(allowed.headers.get('access-control-max-age'), '600');
    assert.match(allowed.headers.get('vary') ?? '', /Origin/);
    assert.equal((await preflight(url, 'http://localhost:5173', 'POST')).headers.get('access-control-allow-origin'), 'http://localhost:5173');
    for (const requestOrigin of ['https://stage.example.com.evil.com', 'https://stage.example.com:444', 'null']) {
      const denied = await preflight(url, requestOrigin);
      assert.equal(await errorCode(denied), 'origin_not_allowed');
      assert.equal(denied.headers.get('access-control-allow-origin'), null);
    }
    assert.equal(await errorCode(await preflight(url)), 'origin_not_allowed');
    assert.equal(await errorCode(await preflight(url, 'https://stage.example.com', 'PATCH')), 'origin_not_allowed');
    assert.equal(await errorCode(await preflight(url, 'https://stage.example.com', 'GET', 'authorization, x-secret')), 'origin_not_allowed');
    const unknownKey = `${base}?key=pk_unknown_key`;
    assert.equal(await errorCode(await preflight(unknownKey, 'https://stage.example.com')), 'not_found');
    assert.equal(await errorCode(await preflight(base, 'https://stage.example.com')), 'not_found');

    assert.equal(await errorCode(await get(url, 'https://stage.example.com', undefined, ownerCookie)), 'invalid_review_token');
    const noOrigin = await fetch(url, { headers: { Authorization: `Bearer ${link.token}` } });
    assert.equal(await errorCode(noOrigin), 'origin_not_allowed');
    assert.equal(noOrigin.headers.get('access-control-allow-origin'), null);
    assert.equal(await errorCode(await get(`${url}&pindrop_token=${link.token}`)), 'invalid_review_token');
    assert.equal(await errorCode(await get(url, 'https://stage.example.com', 'x'.repeat(43))), 'invalid_review_token');
    assert.equal(await errorCode(await get(url, 'https://stage.example.com', otherLink.token)), 'invalid_review_token');
    assert.equal(await errorCode(await get(url, 'https://evil.example.com', link.token)), 'origin_not_allowed');
    const bootstrap = await get(url, 'https://stage.example.com', link.token);
    assert.equal(bootstrap.status, 200);
    assert.deepEqual(widgetBootstrapResponseSchema.parse(await bootstrap.json()), {
      project: { name: project.name, publicKey: project.publicKey },
      pageScope: 'origin-path',
    });
    assert.equal(bootstrap.headers.get('access-control-allow-origin'), 'https://stage.example.com');
    assert.ok((await ProjectModel.findById(project.id))?.lastWidgetSeenAt);
    const probeUrl = `http://127.0.0.1:${probeAddress.port}/widget/probe?key=${project.publicKey}`;
    const authenticated = await get(probeUrl, 'https://stage.example.com', link.token);
    assert.equal(authenticated.status, 200);
    const context: unknown = await authenticated.json();
    assert.deepEqual(context, { guest: {
      projectId: project.id,
      publicKey: project.publicKey,
      projectName: project.name,
      origin: 'https://stage.example.com',
      tokenId: link.link.id,
    } });
    assert.equal(JSON.stringify(context).includes(link.token), false);
    assert.equal(JSON.stringify(context).includes('tokenHash'), false);

    await ProjectModel.updateOne({ _id: project._id, 'reviewTokens.id': link.link.id }, { $set: { 'reviewTokens.$.expiresAt': new Date(Date.now() - 1000) } });
    assert.equal(await errorCode(await get(url, 'https://stage.example.com', link.token)), 'invalid_review_token');
    const revocable = await createReviewLink(owner.id, project.id, { label: 'Revoke', expiresInDays: 14 });
    await revokeReviewLink(owner.id, project.id, revocable.link.id);
    assert.equal(await errorCode(await get(url, 'https://stage.example.com', revocable.token)), 'invalid_review_token');
    const archiveLink = await createReviewLink(owner.id, project.id, { label: 'Archive', expiresInDays: 14 });
    await ProjectModel.updateOne({ _id: project._id }, { $set: { archivedAt: new Date() } });
    const archived = await get(url, 'https://stage.example.com', archiveLink.token);
    assert.equal(await errorCode(archived), 'not_found');
    assert.equal(archived.headers.get('access-control-allow-origin'), null);
    assert.equal(await errorCode(await preflight(url, 'https://stage.example.com')), 'not_found');
  } finally {
    await new Promise<void>((resolve, reject) => appServer.close((error) => error ? reject(error) : resolve()));
    await new Promise<void>((resolve, reject) => probeServer.close((error) => error ? reject(error) : resolve()));
    await disconnectDatabase();
    await replica.stop();
  }
});
