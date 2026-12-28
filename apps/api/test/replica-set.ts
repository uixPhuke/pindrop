import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import mongoose from 'mongoose';

type MongoClient = InstanceType<typeof mongoose.mongo.MongoClient>;

export interface TestReplicaSet {
  uri: string;
  stop: () => Promise<void>;
}

async function freePort(): Promise<number> {
  const server = createServer();
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close();
        reject(new Error('Could not allocate a test port'));
        return;
      }
      server.close(() => resolve(address.port));
    });
  });
}

async function waitForPrimary(client: MongoClient): Promise<void> {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const hello = await client.db('admin').command({ hello: 1 });
      if (hello.isWritablePrimary === true) return;
    } catch {
      // The server is still starting or electing its single member.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Test replica set did not become primary');
}

export async function startTestReplicaSet(): Promise<TestReplicaSet> {
  const externalUri = process.env.PINDROP_TEST_MONGODB_URI;
  const port = externalUri ? new URL(externalUri).port : String(await freePort());
  const dataDirectory = externalUri ? null : await mkdtemp(join(tmpdir(), 'pindrop-mongo-'));
  let child: ChildProcess | null = null;
  if (dataDirectory) {
    child = spawn(process.env.MONGOD_BINARY ?? 'mongod', [
      '--dbpath', dataDirectory,
      '--port', port,
      '--bind_ip', '127.0.0.1',
      '--replSet', 'pindropTest',
      '--quiet',
    ], { stdio: 'ignore' });
  }

  const externalUrl = externalUri ? new URL(externalUri) : null;
  if (externalUrl) externalUrl.pathname = `/pindrop_test_${randomUUID().replaceAll('-', '')}`;
  const base = externalUrl?.toString() ?? `mongodb://127.0.0.1:${port}/pindrop_test`;
  const directUri = `${base}${base.includes('?') ? '&' : '?'}directConnection=true`;
  const client: MongoClient = new mongoose.mongo.MongoClient(directUri, { serverSelectionTimeoutMS: 1000 });

  try {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      try {
        await client.connect();
        break;
      } catch {
        if (child?.exitCode !== null && child?.exitCode !== undefined) {
          throw new Error(`mongod exited with status ${child.exitCode}`);
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    try {
      await client.db('admin').command({ replSetInitiate: { _id: 'pindropTest', members: [{ _id: 0, host: `127.0.0.1:${port}` }] } });
    } catch (error) {
      const alreadyInitialized = error !== null && typeof error === 'object' && 'code' in error && error.code === 23;
      if (!alreadyInitialized) throw error;
    }
    await waitForPrimary(client);
    await client.close();
    const uri = `${base}${base.includes('?') ? '&' : '?'}replicaSet=pindropTest&directConnection=true`;
    return {
      uri,
      stop: async () => {
        if (externalUrl) {
          const cleanup = new mongoose.mongo.MongoClient(uri, { serverSelectionTimeoutMS: 1000 });
          try {
            await cleanup.connect();
            await cleanup.db().dropDatabase();
          } finally {
            await cleanup.close();
          }
        }
        if (child && child.exitCode === null) {
          child.kill('SIGTERM');
          await new Promise<void>((resolve) => child?.once('exit', () => resolve()));
        }
        if (dataDirectory) await rm(dataDirectory, { recursive: true, force: true });
      },
    };
  } catch (error) {
    await client.close();
    if (child && child.exitCode === null) child.kill('SIGTERM');
    if (dataDirectory) await rm(dataDirectory, { recursive: true, force: true });
    throw error;
  }
}
