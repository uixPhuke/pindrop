import { Router } from 'express';
import { z } from 'zod';
import { loginBodySchema, logoutBodySchema, registerBodySchema } from '@pindrop/shared';
import type { ApiEnvironment } from '../config/env.js';
import { authController } from '../controllers/authController.js';
import { requireSameOrigin } from '../middleware/origin.js';
import { requireOwner } from '../middleware/ownerAuth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';

export function authRoutes(env: ApiEnvironment): Router {
  const router = Router();
  const controller = authController(env);
  const sameOrigin = requireSameOrigin(env.appOrigin);
  const authLimit = createRateLimiter({
    max: 10,
    windowMs: 15 * 60 * 1000,
    key: (request) => request.ip ?? 'unknown',
  });

  router.post('/register', sameOrigin, authLimit, validate(registerBodySchema, 'body'), controller.register);
  router.post('/login', sameOrigin, authLimit, validate(loginBodySchema, 'body'), controller.login);
  router.post('/logout', sameOrigin, requireOwner(env.jwtSecret), validate(z.union([logoutBodySchema, z.undefined()]), 'body'), controller.logout);
  router.get('/me', requireOwner(env.jwtSecret), controller.me);
  router.get('/registration-status', controller.registrationStatus);
  return router;
}
