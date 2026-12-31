import type { Metadata } from 'next';
import { registrationStatusResponseSchema } from '@pindrop/shared';
import { AuthForm } from '@/components/AuthForm';

export const metadata: Metadata = { title: 'Create owner account | PinDrop' };

export default async function RegisterPage() {
  const apiBase = (process.env.API_INTERNAL_URL ?? 'http://localhost:4000').replace(/\/$/, '');
  let registrationOpen: boolean | null = null;
  try {
    const response = await fetch(`${apiBase}/api/v1/auth/registration-status`, { cache: 'no-store' });
    if (response.ok) {
      const result = registrationStatusResponseSchema.safeParse(await response.json());
      if (result.success) registrationOpen = result.data.registrationOpen;
    }
  } catch { /* The page displays an API availability state. */ }
  return <AuthForm mode="register" registrationOpen={registrationOpen} />;
}
