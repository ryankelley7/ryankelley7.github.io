import type { CollectionEntry } from 'astro:content';
import { site } from '../data/site';

type Project = CollectionEntry<'projects'>;

/** Newest start date first; ties ordered by title. */
export function sortProjects(projects: Project[]): Project[] {
  return [...projects].sort(
    (a, b) =>
      b.data.started.localeCompare(a.data.started) ||
      a.data.title.localeCompare(b.data.title, 'en'),
  );
}

/**
 * Where a project row links to: the site if there is one, otherwise the repo, otherwise nowhere.
 * The label is the host, plus the path for a page on this site, which would otherwise read as
 * the site the visitor is already on.
 */
export function projectDestination(project: Project): { href: string; label: string } | undefined {
  const href = project.data.links.site ?? project.data.links.repo;
  if (!href) return undefined;
  const url = new URL(href);
  const bare = (host: string) => host.replace(/^www\./, '');
  const host = bare(url.host);
  // With or without www., it is the same site, so the comparison ignores it as the label does.
  const path = host === bare(new URL(site.url).host) ? url.pathname.replace(/\/+$/, '') : '';
  return { href, label: host + path };
}

export function startYear(project: Project): string {
  return project.data.started.slice(0, 4);
}
