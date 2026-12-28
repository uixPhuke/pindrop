import { Router } from 'express';
import {
  projectCreateBodySchema,
  projectIdParamsSchema,
  projectPatchBodySchema,
  projectsListQuerySchema,
} from '@pindrop/shared';
import type { ApiEnvironment } from '../config/env.js';
import { projectController } from '../controllers/projectController.js';
import { requireSameOrigin } from '../middleware/origin.js';
import { requireOwner } from '../middleware/ownerAuth.js';
import { ownerWriteLimit } from '../middleware/ownerWriteLimit.js';
import { validate } from '../middleware/validate.js';
import { reviewLinkRoutes } from './reviewLinks.js';
import { ownerPinRoutes } from './ownerPins.js';

export function projectRoutes(env: ApiEnvironment): Router {
  const router = Router();
  router.use(requireOwner(env.jwtSecret));
  const sameOrigin = requireSameOrigin(env.appOrigin);
  router.get('/', validate(projectsListQuerySchema, 'query'), projectController.list);
  router.post('/', sameOrigin, ownerWriteLimit, validate(projectCreateBodySchema, 'body'), projectController.create);
  router.use('/:projectId/review-links', reviewLinkRoutes(env));
  router.use('/:projectId/pins', ownerPinRoutes(env));
  router.get('/:projectId', validate(projectIdParamsSchema, 'params'), projectController.get);
  router.patch('/:projectId', sameOrigin, ownerWriteLimit, validate(projectIdParamsSchema, 'params'), validate(projectPatchBodySchema, 'body'), projectController.patch);
  return router;
}
