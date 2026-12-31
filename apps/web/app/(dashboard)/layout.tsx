import type { ReactNode } from 'react';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { authResponseSchema } from '@pindrop/shared';
import { AppShell } from '@/components/AppShell';
import { safeReturnTo } from '@/lib/returnTo';

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const cookie = (await cookies()).get('pindrop_session');
  const returnTo = safeReturnTo((await headers()).get('x-pindrop-return-to'));
  if (!cookie) redirect(`/login?next=${encodeURIComponent(returnTo)}`);
  const apiBase = (process.env.API_INTERNAL_URL ?? 'http://localhost:4000').replace(/\/$/, '');
  const response = await fetch(`${apiBase}/api/v1/auth/me`, {
    headers: { Cookie: `pindrop_session=${cookie.value}` }, cache: 'no-store',
  });
  if (response.status === 401) redirect(`/login?next=${encodeURIComponent(returnTo)}`);
  if (!response.ok) throw new Error('PinDrop authentication service is unavailable.');
  const result = authResponseSchema.safeParse(await response.json());
  if (!result.success) throw new Error('PinDrop authentication response was invalid.');
  return <AppShell ownerEmail={result.data.user.email}>{children}</AppShell>;
}
