import { z } from 'zod';
import { authorViewSchema, deviceClassSchema, pinStatusSchema } from './constants.js';
import { isoDateSchema, listResponseSchema, objectIdSchema, paginationQueryFields } from './pagination.js';

export const publicKeySchema = z.string().regex(/^pk_[A-Za-z0-9_-]+$/).max(100);

export const pageUrlSchema = z.string().max(2048).refine((value) => {
  try {
    const url = new URL(value);
    const isLocal = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    return (url.protocol === 'https:' || (isLocal && url.protocol === 'http:'))
      && !url.username && !url.password && !url.search && !url.hash;
  } catch {
    return false;
  }
}, { message: 'Must be a canonical page URL without query or fragment' });

export const anchorSchema = z.strictObject({
  selector: z.string().max(512),
  offsetX: z.number().finite().min(0).max(1),
  offsetY: z.number().finite().min(0).max(1),
  documentX: z.number().finite().nonnegative().max(10_000_000),
  documentY: z.number().finite().nonnegative().max(10_000_000),
  elementTag: z.string().regex(/^[a-z][a-z0-9-]*$/).max(30),
});
export type Anchor = z.infer<typeof anchorSchema>;

export const viewportSchema = z.strictObject({
  width: z.number().int().min(1).max(10_000),
  height: z.number().int().min(1).max(10_000),
});

export const consoleErrorSchema = z.strictObject({
  message: z.string().max(500),
  at: isoDateSchema,
});

export const pinContextSchema = z.strictObject({
  viewport: viewportSchema,
  userAgent: z.string().max(512),
  browser: z.string().max(80),
  device: deviceClassSchema,
  consoleErrors: z.array(consoleErrorSchema).max(10),
});
export type PinContext = z.infer<typeof pinContextSchema>;

export const commentBodySchema = z.string().trim().min(1).max(3000).refine(
  (value) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(value),
  { message: 'Control characters are not allowed' },
);
export const displayNameSchema = z.string().trim().min(1).max(80);

export const pinCreateBodySchema = z.strictObject({
  pageUrl: pageUrlSchema,
  anchor: anchorSchema,
  context: pinContextSchema,
  displayName: displayNameSchema,
  body: commentBodySchema,
});
export type PinCreateBody = z.infer<typeof pinCreateBodySchema>;

export const pinStatusPatchBodySchema = z.strictObject({ status: pinStatusSchema });
export type PinStatusPatchBody = z.infer<typeof pinStatusPatchBodySchema>;

export const pinSummarySchema = z.strictObject({
  id: objectIdSchema,
  projectId: objectIdSchema,
  pageUrl: pageUrlSchema,
  status: pinStatusSchema,
  anchor: anchorSchema,
  createdBy: authorViewSchema,
  firstReplyPreview: z.string().max(160),
  replyCount: z.number().int().nonnegative(),
  context: z.strictObject({
    viewport: viewportSchema,
    browser: z.string().max(80),
    device: deviceClassSchema,
  }),
  createdAt: isoDateSchema,
  updatedAt: isoDateSchema,
});
export type PinSummary = z.infer<typeof pinSummarySchema>;

export const pinViewSchema = pinSummarySchema.extend({ context: pinContextSchema });
export type PinView = z.infer<typeof pinViewSchema>;

export const ownerPinsListQuerySchema = z.strictObject({
  status: pinStatusSchema.optional(),
  pagePath: z.string().startsWith('/').max(2048).refine((value) => !/[?#]/.test(value), {
    message: 'Must be a URL path without query or fragment',
  }).optional(),
  device: deviceClassSchema.optional(),
  ...paginationQueryFields,
});
export const ownerPinsListResponseSchema = listResponseSchema(pinSummarySchema);
export const pinResponseSchema = z.strictObject({ pin: pinViewSchema });

export const widgetKeyQuerySchema = z.strictObject({ key: publicKeySchema });
export const widgetPinsListQuerySchema = z.strictObject({
  key: publicKeySchema,
  pageUrl: pageUrlSchema,
  ...paginationQueryFields,
});
export const widgetPinDetailQuerySchema = z.strictObject({
  key: publicKeySchema,
  pageUrl: pageUrlSchema,
});
export const widgetPinWriteQuerySchema = widgetKeyQuerySchema;
export const widgetBootstrapResponseSchema = z.strictObject({
  project: z.strictObject({
    name: z.string(),
    publicKey: publicKeySchema,
  }),
  pageScope: z.literal('origin-path'),
});
export const widgetPinsListResponseSchema = listResponseSchema(pinSummarySchema);
