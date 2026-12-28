import { z } from 'zod';

export const apiErrorCodeSchema = z.enum([
  'validation_error',
  'unauthenticated',
  'invalid_review_token',
  'origin_not_allowed',
  'forbidden',
  'not_found',
  'conflict',
  'registration_closed',
  'rate_limited',
  'unavailable',
  'internal_error',
]);
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;

export const apiErrorResponseSchema = z.strictObject({
  error: z.strictObject({
    code: apiErrorCodeSchema,
    message: z.string(),
    details: z.array(z.strictObject({ path: z.string(), message: z.string() })).optional(),
    requestId: z.string().min(1),
  }),
});
export type ApiErrorResponse = z.infer<typeof apiErrorResponseSchema>;
