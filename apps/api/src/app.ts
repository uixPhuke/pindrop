import express, { type Express } from 'express';
import { randomUUID } from 'node:crypto';
import { isDatabaseReady } from './config/db.js';

export const app: Express = express();

app.get('/api/v1/health/live', (_request, response) => {
  response.json({ status: 'ok' });
});

app.get('/api/v1/health/ready', (_request, response) => {
  if (!isDatabaseReady()) {
    response.status(503).json({ error: { code: 'unavailable', message: 'Database is not ready.', requestId: `req_${randomUUID()}` } });
    return;
  }
  response.json({ status: 'ready' });
});
