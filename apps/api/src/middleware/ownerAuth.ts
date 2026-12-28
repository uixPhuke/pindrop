import type { RequestHandler } from 'express';
import { ApiError } from '../lib/errors.js';
import { readOwnerCookie } from '../lib/session.js';
import { ownerFromSession } from '../services/authService.js';

export function requireOwner(secret: string): RequestHandler {
  return async (request, response, next) => {
    const token = readOwnerCookie(request);
    if (!token) {
      next(new ApiError(401, 'unauthenticated', 'Sign in to continue.'));
      return;
    }
    response.locals.owner = await ownerFromSession(token, secret);
    next();
  };
}
