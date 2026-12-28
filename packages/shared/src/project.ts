import { z } from 'zod';
import { isoDateSchema, listResponseSchema, objectIdSchema, paginationQueryFields } from './pagination.js';

function parseSiteUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    const isLocal = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    if ((url.protocol !== 'https:' && !(isLocal && url.protocol === 'http:')) || url.username || url.password) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

export const siteUrlSchema = z.string().max(2048).refine((value) => {
  const url = parseSiteUrl(value);
  return url !== null && url.toString().length <= 2048;
}, {
  message: 'Must be an HTTPS URL, or HTTP on localhost',
});

// A review URL adds a bearer token to a valid 2048-character site URL.
export const reviewUrlSchema = z.string().max(4096).refine((value) => {
  const url = parseSiteUrl(value);
  return url !== null && url.toString().length <= 4096;
}, {
  message: 'Must be an HTTPS URL, or HTTP on localhost',
});

export const allowedOriginSchema = z.string().max(2048).refine((value) => {
  const url = parseSiteUrl(value);
  return url !== null && url.pathname === '/' && url.search === '' && url.hash === '';
}, { message: 'Must be an exact HTTPS origin, or HTTP localhost origin' });

export const projectCreateBodySchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  siteUrl: siteUrlSchema,
  allowedDomains: z.array(allowedOriginSchema).min(1).max(20),
}).superRefine((project, context) => {
  const siteOrigin = parseSiteUrl(project.siteUrl)?.origin;
  const allowed = project.allowedDomains.some((origin) => parseSiteUrl(origin)?.origin === siteOrigin);
  if (!allowed) {
    context.addIssue({ code: 'custom', path: ['allowedDomains'], message: 'Must include the site URL origin' });
  }
});
export type ProjectCreateBody = z.infer<typeof projectCreateBodySchema>;

export const projectPatchBodySchema = z.strictObject({
  name: z.string().trim().min(1).max(100).optional(),
  siteUrl: siteUrlSchema.optional(),
  allowedDomains: z.array(allowedOriginSchema).min(1).max(20).optional(),
  archived: z.boolean().optional(),
}).refine((patch) => Object.values(patch).some((value) => value !== undefined), {
  message: 'At least one field is required',
});
export type ProjectPatchBody = z.infer<typeof projectPatchBodySchema>;

export const projectViewSchema = z.strictObject({
  id: objectIdSchema,
  name: z.string(),
  siteUrl: siteUrlSchema,
  allowedDomains: z.array(allowedOriginSchema),
  publicKey: z.string().regex(/^pk_[A-Za-z0-9_-]+$/),
  openPinCount: z.number().int().nonnegative(),
  archivedAt: isoDateSchema.nullable(),
  lastWidgetSeenAt: isoDateSchema.nullable(),
  createdAt: isoDateSchema,
  updatedAt: isoDateSchema,
});
export type ProjectView = z.infer<typeof projectViewSchema>;

export const projectResponseSchema = z.strictObject({ project: projectViewSchema });
export const projectsListResponseSchema = listResponseSchema(projectViewSchema);
export const projectsListQuerySchema = z.strictObject({
  includeArchived: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  ...paginationQueryFields,
});

export const reviewLinkCreateBodySchema = z.strictObject({
  label: z.string().trim().min(1).max(80),
  expiresInDays: z.number().int().min(1).max(30).default(14),
});
export type ReviewLinkCreateBody = z.infer<typeof reviewLinkCreateBodySchema>;

export const reviewLinkViewSchema = z.strictObject({
  id: objectIdSchema,
  label: z.string(),
  createdAt: isoDateSchema,
  expiresAt: isoDateSchema,
  revokedAt: isoDateSchema.nullable(),
});
export type ReviewLinkView = z.infer<typeof reviewLinkViewSchema>;

export const reviewLinksListResponseSchema = z.strictObject({ items: z.array(reviewLinkViewSchema) });
export const reviewLinkCreateResponseSchema = z.strictObject({
  link: reviewLinkViewSchema,
  token: z.string().min(40).max(128),
  reviewUrl: reviewUrlSchema,
});
