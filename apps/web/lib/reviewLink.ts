import type { ReviewLinkView } from '@pindrop/shared';

export function reviewLinkState(link: ReviewLinkView, now: number): 'Active' | 'Expired' | 'Revoked' {
  if (link.revokedAt !== null) return 'Revoked';
  if (Date.parse(link.expiresAt) <= now) return 'Expired';
  return 'Active';
}

export function reviewLinkDate(value: string): string {
  return `${value.slice(0, 16).replace('T', ' ')} UTC`;
}
