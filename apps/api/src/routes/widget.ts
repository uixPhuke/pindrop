import { Router } from 'express';
import {
  guestReplyBodySchema,
  pinCreateBodySchema,
  widgetKeyQuerySchema,
  widgetPinDetailQuerySchema,
  widgetPinIdParamsSchema,
  widgetPinsListQuerySchema,
  widgetPinWriteQuerySchema,
} from '@pindrop/shared';
import { widgetController } from '../controllers/widgetController.js';
import { guestContext } from '../middleware/guestAuth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';

export function widgetRoutes(): Router {
  const router = Router();
  const readLimit = createRateLimiter({
    max: 120,
    windowMs: 60_000,
    key: (request, response) => `${request.ip ?? 'unknown'}:${guestContext(response.locals.guest).projectId}`,
  });
  const writeLimit = createRateLimiter({
    max: 20,
    windowMs: 60 * 60 * 1000,
    key: (request, response) => `${request.ip ?? 'unknown'}:${guestContext(response.locals.guest).tokenId}`,
  });
  router.get('/bootstrap', readLimit, validate(widgetKeyQuerySchema, 'query'), widgetController.bootstrap);
  router.get('/pins', readLimit, validate(widgetPinsListQuerySchema, 'query'), widgetController.listPins);
  router.post('/pins', writeLimit, validate(widgetPinWriteQuerySchema, 'query'), validate(pinCreateBodySchema, 'body'), widgetController.createPin);
  router.get('/pins/:pinId', readLimit, validate(widgetPinIdParamsSchema, 'params'), validate(widgetPinDetailQuerySchema, 'query'), widgetController.getPin);
  router.post('/pins/:pinId/replies', writeLimit, validate(widgetPinIdParamsSchema, 'params'), validate(widgetPinWriteQuerySchema, 'query'), validate(guestReplyBodySchema, 'body'), widgetController.createReply);
  return router;
}
