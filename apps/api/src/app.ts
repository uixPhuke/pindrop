import express, { type Express } from 'express';
import helmet from 'helmet';
import type { ApiEnvironment } from './config/env.js';
import { isDatabaseReady } from './config/db.js';
import { ApiError } from './lib/errors.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { requestId } from './middleware/requestId.js';
import { widgetCors } from './middleware/widgetCors.js';
import { requireGuest } from './middleware/guestAuth.js';
import { authRoutes } from './routes/auth.js';
import { projectRoutes } from './routes/projects.js';
import { widgetRoutes } from './routes/widget.js';

export function createApp(env: ApiEnvironment): Express {
  const app: Express = express();
  app.set('trust proxy', env.trustProxy);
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

  app.use('/api/v1/auth', authRoutes(env));
  app.use('/api/v1/projects', projectRoutes(env));
  app.use('/api/v1/widget', widgetCors, requireGuest, widgetRoutes());
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
