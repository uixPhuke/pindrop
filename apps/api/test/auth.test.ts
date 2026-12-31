import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { SignJWT } from 'jose';
import { authResponseSchema, apiErrorResponseSchema, registrationStatusResponseSchema } from '@pindrop/shared';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { readEnv } from '../src/config/env.js';
import { UserModel } from '../src/models/User.js';
import { startTestReplicaSet } from './replica-set.js';

const origin = 'https://feedback.example.com';
const secret = 'test-session-secret-with-at-least-32-characters';

function jsonRequest(method: string, body: unknown, cookie?: string): RequestInit {
  return {
    method,
    headers: {
      Origin: origin,
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
  };
}

async function errorCode(response: Response): Promise<string> {
  const payload: unknown = await response.json();
  const parsed = apiErrorResponseSchema.parse(payload);
  assert.equal(parsed.error.requestId, response.headers.get('x-request-id'));
  return parsed.error.code;
}

test('only one owner registers; login, session, origin checks, and logout follow the cookie contract', async () => {
  const replica = await startTestReplicaSet();
  const env = readEnv({
    NODE_ENV: 'production',
    APP_ORIGIN: origin,
    MONGODB_URI: replica.uri,
    JWT_SECRET: secret,
  });
  await connectDatabase(replica.uri);
  const server = createApp(env).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No test server address');
    const base = `http://127.0.0.1:${address.port}/api/v1/auth`;

    const beforeRegistration = await fetch(`${base}/registration-status`);
    assert.equal(beforeRegistration.status, 200);
    assert.equal(registrationStatusResponseSchema.parse(await beforeRegistration.json()).registrationOpen, true);

    const noOrigin = await fetch(`${base}/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'owner@example.com', password: 'long secret password' }),
    });
    assert.equal(await errorCode(noOrigin), 'forbidden');
    assert.equal(await UserModel.countDocuments(), 0);

    const registrations = await Promise.all([
      fetch(`${base}/register`, jsonRequest('POST', { email: 'owner@example.com', password: 'long secret password' })),
      fetch(`${base}/register`, jsonRequest('POST', { email: 'other@example.com', password: 'another long secret password' })),
    ]);
    assert.deepEqual(registrations.map((response) => response.status).sort(), [201, 409]);
    assert.equal(await UserModel.countDocuments(), 1);
    const afterRegistration = await fetch(`${base}/registration-status`);
    assert.equal(registrationStatusResponseSchema.parse(await afterRegistration.json()).registrationOpen, false);
    const winner = registrations.find((response) => response.status === 201);
    const loser = registrations.find((response) => response.status === 409);
    assert.ok(winner && loser);
    assert.equal(await errorCode(loser), 'registration_closed');
    const winnerPayload: unknown = await winner.json();
    const registered = authResponseSchema.parse(winnerPayload);
    assert.deepEqual(Object.keys(registered.user).sort(), ['email', 'id', 'role']);
    const stored = await UserModel.findOne({ bootstrapKey: 'owner' }).select('+passwordHash +bootstrapKey');
    assert.ok(stored);
    assert.match(stored.passwordHash, /^\$argon2id\$/);
    assert.equal(stored.email, registered.user.email);
    assert.equal(JSON.stringify(winnerPayload).includes('passwordHash'), false);

    const setCookie = winner.headers.get('set-cookie');
    assert.ok(setCookie);
    assert.match(setCookie, /^pindrop_session=/);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /Secure/i);
    assert.match(setCookie, /SameSite=Lax/i);
    assert.match(setCookie, /Path=\//i);
    const cookie = setCookie.split(';')[0];
    assert.ok(cookie);

    const me = await fetch(`${base}/me`, { headers: { Cookie: cookie } });
    assert.equal(me.status, 200);
    assert.equal(authResponseSchema.parse(await me.json()).user.id, registered.user.id);
    assert.equal(await errorCode(await fetch(`${base}/me`)), 'unauthenticated');
    assert.equal(await errorCode(await fetch(`${base}/me`, { headers: { Cookie: `${cookie}tampered` } })), 'unauthenticated');

    const expired = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' }).setIssuer('pindrop').setAudience('pindrop-owner')
      .setSubject(registered.user.id).setIssuedAt(1).setExpirationTime(2).setJti('expired')
      .sign(new TextEncoder().encode(secret));
    assert.equal(await errorCode(await fetch(`${base}/me`, { headers: { Cookie: `pindrop_session=${expired}` } })), 'unauthenticated');

    const wrongPassword = await fetch(`${base}/login`, jsonRequest('POST', { email: registered.user.email, password: 'wrong' }));
    assert.equal(await errorCode(wrongPassword), 'unauthenticated');
    const wrongOriginLogin = await fetch(`${base}/login`, {
      method: 'POST', headers: { Origin: 'https://evil.example.com', 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: registered.user.email, password: 'long secret password' }),
    });
    assert.equal(await errorCode(wrongOriginLogin), 'forbidden');
    const wrongEmail = await fetch(`${base}/login`, jsonRequest('POST', { email: 'missing@example.com', password: 'long secret password' }));
    assert.equal(await errorCode(wrongEmail), 'unauthenticated');
    const login = await fetch(`${base}/login`, jsonRequest('POST', { email: registered.user.email, password: registered.user.email === 'owner@example.com' ? 'long secret password' : 'another long secret password' }));
    assert.equal(login.status, 200);
    assert.equal(authResponseSchema.parse(await login.json()).user.id, registered.user.id);
    assert.ok(login.headers.get('set-cookie'));

    const wrongOriginLogout = await fetch(`${base}/logout`, { method: 'POST', headers: { Origin: 'https://evil.example.com', Cookie: cookie } });
    assert.equal(await errorCode(wrongOriginLogout), 'forbidden');
    const extraLogoutField = await fetch(`${base}/logout`, jsonRequest('POST', { unexpected: true }, cookie));
    assert.equal(await errorCode(extraLogoutField), 'validation_error');
    const logout = await fetch(`${base}/logout`, { method: 'POST', headers: { Origin: origin, Cookie: cookie } });
    assert.equal(logout.status, 204);
    assert.equal(await logout.text(), '');
    assert.match(logout.headers.get('set-cookie') ?? '', /pindrop_session=;/);
    assert.match(logout.headers.get('set-cookie') ?? '', /Path=\//i);

    assert.equal(await errorCode(await fetch(`${base}/register`, jsonRequest('POST', { email: 'third@example.com', password: 'long secret password' }))), 'registration_closed');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await disconnectDatabase();
    await replica.stop();
  }
});

test('registration and login share the 10-attempts-per-IP limiter', async () => {
  const env = readEnv({ APP_ORIGIN: origin, MONGODB_URI: 'mongodb://127.0.0.1:27017/pindrop_test', JWT_SECRET: secret });
  const server = createApp(env).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No test server address');
    const base = `http://127.0.0.1:${address.port}/api/v1/auth`;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const path = attempt % 2 === 0 ? 'register' : 'login';
      const response = await fetch(`${base}/${path}`, jsonRequest('POST', {}));
      assert.equal(await errorCode(response), 'validation_error');
    }
    const limited = await fetch(`${base}/login`, jsonRequest('POST', {}));
    assert.equal(limited.headers.get('retry-after'), '900');
    assert.equal(await errorCode(limited), 'rate_limited');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
