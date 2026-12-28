import express, { type Express } from 'express';
import helmet from 'helmet';
import { isDatabaseReady } from './config/db.js';
import { ApiError } from './lib/errors.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { requestId } from './middleware/requestId.js';

export const app: Express = express();

app.disable('x-powered-by');
app.use(requestId);
app.use(helmet({ contentSecurityPolicy: false, strictTransportSecurity: false }));
app.use(express.json({ limit: '64kb', strict: true }));

app.get('/api/v1/health/live', (_request, response) => {
  response.json({ status: 'ok' });
});

app.get('/api/v1/health/ready', (_request, response, next) => {
  if (!isDatabaseReady()) {
    next(new ApiError(503, 'unavailable', 'Database is not ready.'));
    return;
  }
  response.json({ status: 'ready' });
});

app.use(notFound);
app.use(errorHandler);
