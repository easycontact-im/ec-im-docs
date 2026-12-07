/**
 * The page layout (EA-262): header (logo, tabs, search, theme, Support, Dashboard), the tab's sidebar, the article
 * with its table of contents and prev/next, the search dialog. Everything is on this site: styles, script, fonts and
 * icons are files of dist/, nothing loads from another host. The theme is set before the first paint (no flash) by
 * /assets/theme.js, a file rather than an inline script so nginx.conf's Content-Security-Policy allows scripts from 'self' only.
 */
import { escapeHtml, type Heading } from './render.ts';
import type { Navigation, NavPage, SiteConfig } from './nav.ts';
import { icon } from './icons.ts';

export const SITE_URL = 'https://docs.easyalert.io';

export interface PageView {
  path: string;
  url: string;
  title: string;
  description: string;
  group: string;
  tab: string;
  html: string;
  headings: Heading[];
  prev?: NavPage & { title: string };
  next?: NavPage & { title: string };
}

/**
 * An asset's address with the build's version (a hash of the assets): nginx lets browsers keep /assets/ for an hour,
 * so without it a deploy showed new pages with the old style sheet (5 Dec 2026). A new version is a new address.
 */
export function asset(name: string, version: string): string {
  return `/assets/${name}${version ? `?v=${version}` : ''}`;
}

/** LinkedIn's mark (Simple Icons, CC0: https://simpleicons.org/?q=linkedin); Lucide 1.x has no brand icons */
const SOCIAL_ICONS: Record<string, string> = {
  linkedin:
    '<svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 1 1 0-4.125 2.062 2.062 0 0 1 0 4.125zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg>',
};

/**
 * The page. The look is Mintlify's "mint" theme, which the site had before EA-262 (owner, 5 Dec 2026): a two-row
 * header (logo, search in the middle, Support, Dashboard, theme; the section tabs under it), the sidebar with each
 * page's icon and the current page on a tinted background, cards with a bare icon, "On this page" on the right.
 */
export function layout(
  page: PageView,
  nav: Navigation,
  config: SiteConfig,
  titles: Map<string, string>,
  icons: Map<string, string> = new Map(),
  version = '',
): string {
  const tabs = nav.tabs
    .map((t) => `<a href="${t.url}"${t.tab === page.tab ? ' aria-current="true"' : ''}>${escapeHtml(t.tab)}</a>`)
    .join('');
  const tab = nav.tabs.find((t) => t.tab === page.tab);
  const sidebar = (tab?.groups ?? [])
    .map(
      (g) =>
        `<div class="nav-group"><div class="nav-group-title">${escapeHtml(g.group)}</div><ul>` +
        g.pages
          .map((p) => {
            const name = icons.get(p.path);
            const current = p.path === page.path ? ' aria-current="page"' : '';
            return `<li><a href="${p.url}"${current}>${name ? icon(name, 'icon nav-icon') : ''}<span>${escapeHtml(titles.get(p.path) ?? p.path)}</span></a></li>`;
          })
          .join('') +
        '</ul></div>',
    )
    .join('');
  const toc = page.headings.length
    ? `<aside class="toc" aria-label="On this page"><div class="toc-title">${icon('align-left')}On this page</div><ul>${page.headings
        .map((h) => `<li class="toc-${h.level}"><a href="#${h.id}">${escapeHtml(h.text)}</a></li>`)
        .join('')}</ul></aside>`
    : '<aside class="toc" aria-hidden="true"></aside>';
  const pager =
    page.prev || page.next
      ? `<nav class="pager" aria-label="Previous and next page">${
          page.prev
            ? `<a class="prev" href="${page.prev.url}"><span class="sr-only">Previous: </span>${icon('chevron-left')}${escapeHtml(page.prev.title)}</a>`
            : '<span></span>'
        }${page.next ? `<a class="next" href="${page.next.url}"><span class="sr-only">Next: </span>${escapeHtml(page.next.title)}${icon('chevron-right')}</a>` : ''}</nav>`
      : '';
  const links = (config.navbar?.links ?? []).map((l) => `<a class="nav-link" href="${escapeHtml(l.href)}">${escapeHtml(l.label)}</a>`).join('');
  const primary = config.navbar?.primary
    ? `<a class="button" href="${escapeHtml(config.navbar.primary.href)}">${escapeHtml(config.navbar.primary.label)}${icon('chevron-right')}</a>`
    : '';
  const socials = Object.entries(config.footer?.socials ?? {})
    .map(([name, href]) => {
      const label = name[0].toUpperCase() + name.slice(1);
      return `<a href="${escapeHtml(href)}" rel="noopener" aria-label="${escapeHtml(label)}">${SOCIAL_ICONS[name] ?? escapeHtml(label)}</a>`;
    })
    .join('');
  const title = page.path === 'index' ? `${config.name} Docs` : `${page.title} · ${config.name} Docs`;
  const description = page.description || `${config.name} documentation`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<link rel="canonical" href="${SITE_URL}${page.url}">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${SITE_URL}${page.url}">
<meta property="og:type" content="article">
<link rel="icon" href="/images/favicon.svg" type="image/svg+xml"><link rel="icon" href="/images/favicon.ico" sizes="32x32"><link rel="icon" href="/images/favicon-32x32.png" type="image/png" sizes="32x32"><link rel="apple-touch-icon" href="/images/favicon-512x512.png">
<link rel="stylesheet" href="${asset('style.css', version)}">
<script src="${asset('theme.js', version)}"></script>
<script type="module" src="${asset('app.js', version)}"></script>
</head>
<body>
<a class="skip" href="#content">Skip to content</a>
<header class="top">
  <div class="top-row"><div class="top-inner">
    <button type="button" class="icon-button menu" aria-label="Open navigation" aria-expanded="false" aria-controls="sidebar">${icon('menu')}</button>
    <a class="logo" href="/" aria-label="${escapeHtml(config.name)} Docs home"><img class="logo-light" src="/images/logo-light.png" alt="" width="120" height="25"><img class="logo-dark" src="/images/logo-dark.png" alt="" width="120" height="25"></a>
    <button type="button" class="search-button" data-search-open aria-haspopup="dialog">${icon('search')}<span>Search...</span><kbd data-shortcut>Ctrl K</kbd></button>
    <div class="top-actions">${links}${primary}<button type="button" class="icon-button" data-theme-toggle aria-label="Switch theme">${icon('moon', 'icon theme-dark')}${icon('sun', 'icon theme-light')}</button></div>
  </div></div>
  <div class="top-tabs"><nav class="tabs-nav top-inner" aria-label="Sections">${tabs}</nav></div>
</header>
<div class="layout">
  <nav class="sidebar" id="sidebar" aria-label="${escapeHtml(page.tab)}"><div class="sidebar-tabs">${tabs}</div>${sidebar}</nav>
  <main id="content" tabindex="-1">
    <article>
      <p class="eyebrow">${escapeHtml(page.group)}</p>
      <h1>${escapeHtml(page.title)}</h1>
      ${page.description ? `<p class="lead">${escapeHtml(page.description)}</p>` : ''}
      ${page.html}
      ${pager}
      <footer class="bottom"><div class="socials">${socials}</div><span>© ${new Date().getUTCFullYear()} ${escapeHtml(config.name)}</span></footer>
    </article>
  </main>
  ${toc}
</div>
<dialog class="search" aria-label="Search the documentation">
  <form method="dialog" role="search"><label class="search-field">${icon('search')}<span class="sr-only">Search</span><input type="search" name="q" placeholder="Search the docs" autocomplete="off" spellcheck="false"></label></form>
  <ul class="results" role="listbox" aria-label="Results"></ul>
  <p class="search-empty" hidden>No results.</p>
</dialog>
</body>
</html>
`;
}

/** An address that moved (docs.json redirects): an immediate refresh, which search engines take as a permanent move */
export function redirect(destination: string): string {
  const to = escapeHtml(destination);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Moved</title><link rel="canonical" href="${SITE_URL}${to}"><meta http-equiv="refresh" content="0; url=${to}"><meta name="robots" content="noindex"></head>
<body><p>This page moved to <a href="${to}">${to}</a>.</p></body></html>
`;
}

export function notFound(config: SiteConfig, version = ''): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Page not found · ${escapeHtml(config.name)} Docs</title><link rel="icon" href="/images/favicon.svg" type="image/svg+xml"><link rel="icon" href="/images/favicon.ico" sizes="32x32"><link rel="icon" href="/images/favicon-32x32.png" type="image/png" sizes="32x32"><link rel="apple-touch-icon" href="/images/favicon-512x512.png"><link rel="stylesheet" href="${asset('style.css', version)}"><script src="${asset('theme.js', version)}"></script></head>
<body><main class="not-found"><h1>Page not found</h1><p>The page you asked for is not in the documentation.</p><p><a class="button" href="/">Documentation home</a></p></main></body></html>
`;
}
