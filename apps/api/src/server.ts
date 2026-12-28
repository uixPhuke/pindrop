import { app } from './app.js';
import { readEnv } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';

const env = readEnv();
await connectDatabase(env.mongodbUri);
app.set('trust proxy', env.trustProxy);

const server = app.listen(env.port, () => {
  process.stdout.write(`PinDrop API listening on ${env.port}\n`);
});

async function shutdown() {
  server.close();
  await disconnectDatabase();
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
