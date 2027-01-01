import { allowedOriginSchema, projectCreateBodySchema, siteUrlSchema } from '@pindrop/shared';

export function siteOrigin(siteUrl: string): string | null {
  if (!siteUrlSchema.safeParse(siteUrl).success) return null;
  return new URL(siteUrl).origin;
}

export function exactOrigin(input: string): string | null {
  const trimmed = input.trim();
  if (!allowedOriginSchema.safeParse(trimmed).success) return null;
  return new URL(trimmed).origin;
}

export function projectInput(name: string, siteUrl: string, extraOrigins: string[]) {
  const primaryOrigin = siteOrigin(siteUrl);
  return projectCreateBodySchema.safeParse({
    name,
    siteUrl,
    allowedDomains: primaryOrigin ? [...new Set([primaryOrigin, ...extraOrigins])] : extraOrigins,
  });
}
