import { projectViewSchema, type ProjectView } from '@pindrop/shared';

export function embedSnippet(appOrigin: string, project: Pick<ProjectView, 'publicKey'>): string {
  const origin = new URL(appOrigin).origin;
  projectViewSchema.shape.publicKey.parse(project.publicKey);
  return `<script async src="${origin}/widget.js" data-pindrop-key="${project.publicKey}"></script>`;
}

export function cspExample(appOrigin: string): string {
  const origin = new URL(appOrigin).origin;
  return `script-src 'self' ${origin};\nconnect-src 'self' ${origin};`;
}
