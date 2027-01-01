import type { ProjectView } from '@pindrop/shared';

export function filterProjects(items: ProjectView[], search: string): ProjectView[] {
  const query = search.trim().toLowerCase();
  if (!query) return items;
  return items.filter((item) => `${item.name} ${item.siteUrl}`.toLowerCase().includes(query));
}
