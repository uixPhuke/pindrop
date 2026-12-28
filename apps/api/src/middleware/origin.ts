import type { RequestHandler } from 'express';
import { ApiError } from '../lib/errors.js';

export function requireSameOrigin(appOrigin: string): RequestHandler {
  return (request, _response, next) => {
    if (request.get('origin') !== appOrigin) {
      next(new ApiError(403, 'forbidden', 'Request origin is not allowed.'));
      return;
    }
    next();
  };
}
