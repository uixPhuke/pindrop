import { Router } from 'express';
import {
  ownerPinsListQuerySchema,
  pinIdParamsSchema,
  pinStatusPatchBodySchema,
  projectIdParamsSchema,
} from '@pindrop/shared';
import type { ApiEnvironment } from '../config/env.js';
import { ownerPinController } from '../controllers/ownerPinController.js';
import { requireSameOrigin } from '../middleware/origin.js';
import { ownerWriteLimit } from '../middleware/ownerWriteLimit.js';
import { validate } from '../middleware/validate.js';

export function ownerPinRoutes(env: ApiEnvironment): Router {
  const router = Router({ mergeParams: true });
  router.get('/', validate(projectIdParamsSchema, 'params'), validate(ownerPinsListQuerySchema, 'query'), ownerPinController.list);
  router.get('/:pinId', validate(pinIdParamsSchema, 'params'), ownerPinController.get);
  router.patch('/:pinId', requireSameOrigin(env.appOrigin), ownerWriteLimit,
    validate(pinIdParamsSchema, 'params'), validate(pinStatusPatchBodySchema, 'body'), ownerPinController.patch);
  return router;
}
