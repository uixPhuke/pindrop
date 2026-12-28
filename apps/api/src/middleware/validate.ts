import type { RequestHandler } from 'express';
import type { z } from 'zod';
import { ApiError } from '../lib/errors.js';
import { validationDetails } from '../lib/validationDetails.js';

export type InputSource = 'body' | 'query' | 'params' | 'headers';

export function validate(schema: z.ZodType, source: InputSource): RequestHandler {
  return (request, response, next) => {
    const input: unknown = request[source];
    const result = schema.safeParse(input);
    if (!result.success) {
      next(new ApiError(400, 'validation_error', 'Check the submitted fields.', validationDetails(result.error)));
      return;
    }
    const validated: unknown = response.locals.validated;
    const inputs: Record<string, unknown> = validated !== null && typeof validated === 'object'
      ? { ...validated }
      : {};
    inputs[source] = result.data;
    response.locals.validated = inputs;
    if (source === 'body') request.body = result.data;
    next();
  };
}
