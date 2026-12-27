import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose, { Types } from 'mongoose';
import { readEnv } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase, isDatabaseReady } from '../src/config/db.js';
import { UserModel } from '../src/models/User.js';
import { ProjectModel } from '../src/models/Project.js';
import { PinModel } from '../src/models/Pin.js';
import { ReplyModel } from '../src/models/Reply.js';
import { startTestReplicaSet } from './replica-set.js';

const validEnv = {
  NODE_ENV: 'production',
  APP_ORIGIN: 'https://feedback.example.com',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/pindrop',
  JWT_SECRET: 'a-secure-secret-with-at-least-32-characters',
  PORT: '4000',
  TRUST_PROXY: '1',
};

test('production environment rejects missing or unsafe settings without echoing secrets', () => {
  assert.equal(readEnv(validEnv).port, 4000);
  assert.throws(() => readEnv({ ...validEnv, APP_ORIGIN: 'http://feedback.example.com' }), /APP_ORIGIN/);
  assert.throws(() => readEnv({ ...validEnv, JWT_SECRET: 'short' }), /JWT_SECRET/);
  assert.throws(() => readEnv({ ...validEnv, JWT_SECRET: 'x'.repeat(32) }), /JWT_SECRET/);
  assert.throws(() => readEnv({ ...validEnv, MONGODB_URI: undefined }), /MONGODB_URI/);
  assert.throws(() => readEnv({ ...validEnv, PORT: '99999' }), /PORT/);
});

test('isolated replica set supports indexes, readiness, and transactions', async () => {
  const replica = await startTestReplicaSet();
  try {
    assert.equal(isDatabaseReady(), false);
    await connectDatabase(replica.uri);
    assert.equal(isDatabaseReady(), true);

    const [userIndexes, projectIndexes, pinIndexes, replyIndexes] = await Promise.all([
      UserModel.collection.indexes(),
      ProjectModel.collection.indexes(),
      PinModel.collection.indexes(),
      ReplyModel.collection.indexes(),
    ]);
    assert.ok(userIndexes.some((index) => index.name === 'email_1' && index.unique === true));
    assert.ok(projectIndexes.some((index) => index.name === 'publicKey_1' && index.unique === true));
    assert.ok(pinIndexes.some((index) => index.name === 'projectId_1_pageKey_1_createdAt_1__id_1'));
    assert.ok(replyIndexes.some((index) => index.name === 'pinId_1_createdAt_1__id_1'));

    const owner = await UserModel.create({ email: 'owner@example.com', passwordHash: 'hash', role: 'owner' });
    const project = await ProjectModel.create({
      ownerId: owner._id,
      name: 'Staging',
      siteUrl: 'https://staging.example.com',
      allowedDomains: ['https://staging.example.com'],
      publicKey: 'pk_test',
    });
    const pinId = new Types.ObjectId();
    await mongoose.connection.transaction(async (session) => {
      await PinModel.create([{
        _id: pinId,
        projectId: project._id,
        pageUrl: 'https://staging.example.com/pricing',
        pageKey: 'https://staging.example.com/pricing',
        anchor: { selector: '#cta', offsetX: 0.5, offsetY: 0.5, documentX: 10, documentY: 20, elementTag: 'button' },
        context: { viewport: { width: 1440, height: 900 }, userAgent: 'test', browser: 'test', device: 'desktop', consoleErrors: [] },
        createdBy: { kind: 'guest', displayName: 'Alex' },
        replyCount: 1,
      }], { session });
      await ReplyModel.create([{
        pinId,
        projectId: project._id,
        author: { kind: 'guest', displayName: 'Alex' },
        body: 'Please review this button.',
      }], { session });
    });
    assert.equal(await PinModel.countDocuments({ projectId: project._id }), 1);
    assert.equal(await ReplyModel.countDocuments({ pinId }), 1);

    await assert.rejects(() => mongoose.connection.transaction(async (session) => {
      await ReplyModel.create([{ pinId, projectId: project._id, author: { kind: 'guest', displayName: 'Alex' }, body: 'Rollback' }], { session });
      throw new Error('force rollback');
    }), /force rollback/);
    assert.equal(await ReplyModel.countDocuments({ pinId }), 1);
  } finally {
    await disconnectDatabase();
    assert.equal(isDatabaseReady(), false);
    await replica.stop();
  }
});
