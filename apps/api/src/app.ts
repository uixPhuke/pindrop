import express, { type Express } from 'express';

export const app: Express = express();

app.get('/api/v1/health/live', (_request, response) => {
  response.json({ status: 'ok' });
});
