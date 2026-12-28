import { userViewSchema } from '@pindrop/shared';
import type { RequestHandler } from 'express';
import { createRateLimiter } from './rateLimit.js';

// One bucket per owner across all owner mutation routes in this API process.
export const ownerWriteLimit: RequestHandler = createRateLimiter({
  max: 120,
  windowMs: 60_000,
  key: (_request, response) => userViewSchema.parse(response.locals.owner).id,
});
