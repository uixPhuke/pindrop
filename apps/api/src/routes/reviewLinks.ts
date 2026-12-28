import { Router } from 'express';
import { projectIdParamsSchema, reviewLinkCreateBodySchema, reviewLinkIdParamsSchema } from '@pindrop/shared';
import type { ApiEnvironment } from '../config/env.js';
import { reviewLinkController } from '../controllers/reviewLinkController.js';
import { requireSameOrigin } from '../middleware/origin.js';
import { ownerWriteLimit } from '../middleware/ownerWriteLimit.js';
import { validate } from '../middleware/validate.js';

export function reviewLinkRoutes(env: ApiEnvironment): Router {
  const router = Router({ mergeParams: true });
  const sameOrigin = requireSameOrigin(env.appOrigin);
  router.get('/', validate(projectIdParamsSchema, 'params'), reviewLinkController.list);
  router.post('/', sameOrigin, ownerWriteLimit, validate(projectIdParamsSchema, 'params'), validate(reviewLinkCreateBodySchema, 'body'), reviewLinkController.create);
  router.delete('/:linkId', sameOrigin, ownerWriteLimit, validate(reviewLinkIdParamsSchema, 'params'), reviewLinkController.revoke);
  return router;
}
