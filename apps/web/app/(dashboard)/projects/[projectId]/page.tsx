import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { projectIdParamsSchema, projectResponseSchema } from '@pindrop/shared';
import { ProjectDetail } from '@/components/ProjectDetail';

export const metadata: Metadata = { title: 'Project setup | PinDrop' };

export default async function ProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const parsed = projectIdParamsSchema.safeParse(await params);
  if (!parsed.success) notFound();
  const cookie = (await cookies()).get('pindrop_session');
  if (!cookie) redirect(`/login?next=${encodeURIComponent(`/projects/${parsed.data.projectId}`)}`);
  const apiBase = (process.env.API_INTERNAL_URL ?? 'http://localhost:4000').replace(/\/$/, '');
  const response = await fetch(`${apiBase}/api/v1/projects/${parsed.data.projectId}`, {
    headers: { Cookie: `pindrop_session=${cookie.value}` }, cache: 'no-store',
  });
  if (response.status === 401) redirect(`/login?next=${encodeURIComponent(`/projects/${parsed.data.projectId}`)}`);
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error('PinDrop project service is unavailable.');
  const result = projectResponseSchema.safeParse(await response.json());
  if (!result.success) throw new Error('PinDrop project response was invalid.');
  return <ProjectDetail initialProject={result.data.project} appOrigin={process.env.APP_ORIGIN ?? 'http://localhost:3000'} />;
}
