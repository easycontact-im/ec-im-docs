/**
 * The link check (EA-262): every internal link on every page must reach a page of the site, and a `#fragment` a
 * heading on it; a broken link stops the build with the page that holds it. External links (http, https, mailto) are
 * not fetched: the build never reaches the network.
 */

export interface PageLinks {
  /** the page's path, for the message */
  path: string;
  links: string[];
}

export interface Target {
  url: string;
  ids: Set<string>;
}

/** Each broken link as "page → link (reason)"; empty when every link resolves */
export function brokenLinks(pages: PageLinks[], targets: Target[], files: Set<string>): string[] {
  const byUrl = new Map(targets.map((t) => [t.url, t]));
  const broken: string[] = [];
  for (const page of pages) {
    const own = byUrl.get(page.path === 'index' ? '/' : `/${page.path}`);
    for (const link of page.links) {
      const reason = check(link, own, byUrl, files);
      if (reason) broken.push(`${page.path} → ${link} (${reason})`);
    }
  }
  return broken;
}

function check(link: string, own: Target | undefined, byUrl: Map<string, Target>, files: Set<string>): string | null {
  if (!link) return 'empty link';
  if (/^(https?:|mailto:|tel:)/i.test(link)) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(link)) return 'scheme not allowed';
  const [pathPart, fragment] = link.split('#', 2);
  if (!pathPart) return fragment && own && !own.ids.has(fragment) ? 'no such heading on this page' : null;
  if (!pathPart.startsWith('/')) return 'internal links start with /';
  if (files.has(pathPart)) return null; // an image or another static file
  const target = byUrl.get(pathPart.replace(/\/$/, '') || '/');
  if (!target) return 'no such page';
  if (fragment && !target.ids.has(fragment)) return 'no such heading on that page';
  return null;
}
