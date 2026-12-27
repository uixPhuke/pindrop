import { z } from 'zod';

export const objectIdSchema = z.string().regex(/^[0-9a-f]{24}$/i, 'Must be a MongoDB ObjectId');
export const isoDateSchema = z.iso.datetime({ offset: true });

export const paginationQueryFields = {
  limit: z.coerce.number().int().min(1).max(100).default(30),
  cursor: z.string().min(1).max(512).optional(),
};

export function listResponseSchema<Item extends z.ZodType>(itemSchema: Item) {
  return z.strictObject({
    items: z.array(itemSchema),
    nextCursor: z.string().nullable(),
  });
}

export const projectIdParamsSchema = z.strictObject({ projectId: objectIdSchema });
export const pinIdParamsSchema = z.strictObject({
  projectId: objectIdSchema,
  pinId: objectIdSchema,
});
export const reviewLinkIdParamsSchema = z.strictObject({
  projectId: objectIdSchema,
  linkId: objectIdSchema,
});
export const widgetPinIdParamsSchema = z.strictObject({ pinId: objectIdSchema });
