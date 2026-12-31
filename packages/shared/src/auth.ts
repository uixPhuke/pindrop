import { z } from 'zod';
import { userRoleSchema } from './constants.js';
import { objectIdSchema } from './pagination.js';

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const passwordSchema = z.string().min(12).max(128);

export const registerBodySchema = z.strictObject({
  email: emailSchema,
  password: passwordSchema,
});
export type RegisterBody = z.infer<typeof registerBodySchema>;

export const loginBodySchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1),
});
export type LoginBody = z.infer<typeof loginBodySchema>;

export const logoutBodySchema = z.strictObject({});

export const userViewSchema = z.strictObject({
  id: objectIdSchema,
  email: z.email().max(254),
  role: userRoleSchema,
});
export type UserView = z.infer<typeof userViewSchema>;

export const authResponseSchema = z.strictObject({ user: userViewSchema });
export const meResponseSchema = authResponseSchema;

export const registrationStatusResponseSchema = z.strictObject({ registrationOpen: z.boolean() });
