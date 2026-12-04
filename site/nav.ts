/**
 * The site's structure from docs.json (EA-262; the file kept the shape the pages were written for): tabs, each with
 * groups of pages (or a plain page list, one group named after the tab). A page is its file path without .mdx; its
 * address is "/" + that path ("index" is "/"), the address the pages had on Mintlify, so old links keep working.
 */

export interface SiteConfig {
  name: string;
  navigation: { tabs: { tab: string; groups?: { group: string; pages: string[] }[]; pages?: string[] }[] };
  navbar?: { links?: { label: string; href: string }[]; primary?: { label: string; href: string } };
  footer?: { socials?: Record<string, string> };
  api?: { tab: string; group: string };
  /** old addresses that moved: each source answers with its destination */
  redirects?: { source: string; destination: string }[];
}

export interface NavPage {
  path: string;
  url: string;
  tab: string;
  group: string;
}

export interface NavGroup {
  group: string;
  pages: NavPage[];
}

export interface NavTab {
  tab: string;
  url: string;
  groups: NavGroup[];
}

export interface Navigation {
  tabs: NavTab[];
  /** every page in reading order (prev/next) */
  pages: NavPage[];
}

export class NavError extends Error {}

export function urlOf(path: string): string {
  return path === 'index' ? '/' : `/${path}`;
}

/** Where a page's HTML is written in dist/ (served as /path through try_files $uri.html, site/serve.ts and nginx.conf) */
export function fileOf(path: string): string {
  return `${path}.html`;
}

export function readNavigation(config: SiteConfig): Navigation {
  const seen = new Set<string>();
  const pages: NavPage[] = [];
  const tabs = config.navigation.tabs.map((tab) => {
    const groups = tab.groups ?? [{ group: tab.tab, pages: tab.pages ?? [] }];
    const navGroups = groups.map((g) => ({
      group: g.group,
      pages: g.pages.map((path) => {
        if (!/^[a-z0-9][a-z0-9/-]*$/.test(path)) throw new NavError(`docs.json: "${path}" is not a page path (lower case, no .mdx)`);
        if (seen.has(path)) throw new NavError(`docs.json: "${path}" is listed twice`);
        seen.add(path);
        const page = { path, url: urlOf(path), tab: tab.tab, group: g.group };
        pages.push(page);
        return page;
      }),
    }));
    const first = navGroups.flatMap((g) => g.pages)[0];
    if (!first) throw new NavError(`docs.json: the tab "${tab.tab}" has no pages`);
    return { tab: tab.tab, url: first.url, groups: navGroups };
  });
  return { tabs, pages };
}

export function neighbours(nav: Navigation, path: string): { prev?: NavPage; next?: NavPage } {
  const i = nav.pages.findIndex((p) => p.path === path);
  return { prev: i > 0 ? nav.pages[i - 1] : undefined, next: i >= 0 && i < nav.pages.length - 1 ? nav.pages[i + 1] : undefined };
}
