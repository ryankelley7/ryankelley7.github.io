import type { CollectionEntry } from 'astro:content';

type Project = CollectionEntry<'projects'>;

/** Newest start date first; ties ordered by title. */
export function sortProjects(projects: Project[]): Project[] {
  return [...projects].sort(
    (a, b) =>
      b.data.started.localeCompare(a.data.started) ||
      a.data.title.localeCompare(b.data.title, 'en'),
  );
}

/** Where a project row links to: the site if there is one, otherwise the repo, otherwise nowhere. */
export function projectDestination(project: Project): { href: string; host: string } | undefined {
  const href = project.data.links.site ?? project.data.links.repo;
  if (!href) return undefined;
  return { href, host: new URL(href).host.replace(/^www\./, '') };
}

export function startYear(project: Project): string {
  return project.data.started.slice(0, 4);
}
