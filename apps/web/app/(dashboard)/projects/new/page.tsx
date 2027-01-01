import type { Metadata } from 'next';
import { ProjectForm } from '@/components/ProjectForm';

export const metadata: Metadata = { title: 'New project | PinDrop' };

export default function NewProjectPage() { return <ProjectForm />; }
