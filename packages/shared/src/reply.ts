import { z } from 'zod';
import { authorViewSchema } from './constants.js';
import { isoDateSchema, objectIdSchema } from './pagination.js';
import { commentBodySchema, displayNameSchema, pageUrlSchema, pinViewSchema } from './pin.js';

export const replyViewSchema = z.strictObject({
  id: objectIdSchema,
  pinId: objectIdSchema,
  author: authorViewSchema,
  body: commentBodySchema,
  createdAt: isoDateSchema,
});
export type ReplyView = z.infer<typeof replyViewSchema>;

export const ownerReplyBodySchema = z.strictObject({ body: commentBodySchema });
export type OwnerReplyBody = z.infer<typeof ownerReplyBodySchema>;

export const guestReplyBodySchema = z.strictObject({
  pageUrl: pageUrlSchema,
  displayName: displayNameSchema,
  body: commentBodySchema,
});
export type GuestReplyBody = z.infer<typeof guestReplyBodySchema>;

export const replyCreateResponseSchema = z.strictObject({ reply: replyViewSchema });
export const pinDetailResponseSchema = z.strictObject({
  pin: pinViewSchema,
  replies: z.array(replyViewSchema),
});
export const pinCreateResponseSchema = z.strictObject({
  pin: pinViewSchema,
  firstReply: replyViewSchema,
});
