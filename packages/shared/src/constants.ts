import { z } from 'zod';

export const pinStatusSchema = z.enum(['open', 'in_progress', 'resolved']);
export type PinStatus = z.infer<typeof pinStatusSchema>;

export const deviceClassSchema = z.enum(['desktop', 'tablet', 'mobile', 'unknown']);
export type DeviceClass = z.infer<typeof deviceClassSchema>;

export const authorKindSchema = z.enum(['guest', 'owner']);
export type AuthorKind = z.infer<typeof authorKindSchema>;

export const authorViewSchema = z.strictObject({
  kind: authorKindSchema,
  displayName: z.string().min(1).max(80),
});
export type AuthorView = z.infer<typeof authorViewSchema>;

export const userRoleSchema = z.literal('owner');
export type UserRole = z.infer<typeof userRoleSchema>;
