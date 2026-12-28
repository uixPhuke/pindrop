import { Router } from 'express';
import {
  projectCreateBodySchema,
  projectIdParamsSchema,
  projectPatchBodySchema,
  projectsListQuerySchema,
  userViewSchema,
} from '@pindrop/shared';
import type { ApiEnvironment } from '../config/env.js';
import { projectController } from '../controllers/projectController.js';
import { requireSameOrigin } from '../middleware/origin.js';
import { requireOwner } from '../middleware/ownerAuth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';

export function projectRoutes(env: ApiEnvironment): Router {
  const router = Router();
  router.use(requireOwner(env.jwtSecret));
  const sameOrigin = requireSameOrigin(env.appOrigin);
  const writeLimit = createRateLimiter({
    max: 120,
    windowMs: 60_000,
    key: (_request, response) => userViewSchema.parse(response.locals.owner).id,
  });
  router.get('/', validate(projectsListQuerySchema, 'query'), projectController.list);
  router.post('/', sameOrigin, writeLimit, validate(projectCreateBodySchema, 'body'), projectController.create);
  router.get('/:projectId', validate(projectIdParamsSchema, 'params'), projectController.get);
  router.patch('/:projectId', sameOrigin, writeLimit, validate(projectIdParamsSchema, 'params'), validate(projectPatchBodySchema, 'body'), projectController.patch);
  return router;
}
