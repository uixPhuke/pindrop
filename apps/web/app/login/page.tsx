import type { Metadata } from 'next';
import { AuthForm } from '@/components/AuthForm';
import { safeReturnTo } from '@/lib/returnTo';

export const metadata: Metadata = { title: 'Sign in | PinDrop' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <AuthForm mode="login" next={safeReturnTo(next)} />;
}
