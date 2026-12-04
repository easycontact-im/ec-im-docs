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

export function layout(page: PageView, nav: Navigation, config: SiteConfig, titles: Map<string, string>): string {
  const tabs = nav.tabs
    .map((t) => `<a href="${t.url}"${t.tab === page.tab ? ' aria-current="true"' : ''}>${escapeHtml(t.tab)}</a>`)
    .join('');
  const tab = nav.tabs.find((t) => t.tab === page.tab);
  const sidebar = (tab?.groups ?? [])
    .map(
      (g) =>
        `<div class="nav-group"><div class="nav-group-title">${escapeHtml(g.group)}</div><ul>` +
        g.pages
          .map((p) => `<li><a href="${p.url}"${p.path === page.path ? ' aria-current="page"' : ''}>${escapeHtml(titles.get(p.path) ?? p.path)}</a></li>`)
          .join('') +
        '</ul></div>',
    )
    .join('');
  const toc = page.headings.length
    ? `<aside class="toc" aria-label="On this page"><div class="toc-title">On this page</div><ul>${page.headings
        .map((h) => `<li class="toc-${h.level}"><a href="#${h.id}">${escapeHtml(h.text)}</a></li>`)
        .join('')}</ul></aside>`
    : '<aside class="toc" aria-hidden="true"></aside>';
  const pager =
    page.prev || page.next
      ? `<nav class="pager" aria-label="Previous and next page">${
          page.prev ? `<a class="prev" href="${page.prev.url}"><span>Previous</span>${escapeHtml(page.prev.title)}</a>` : '<span></span>'
        }${page.next ? `<a class="next" href="${page.next.url}"><span>Next</span>${escapeHtml(page.next.title)}</a>` : ''}</nav>`
      : '';
  const links = (config.navbar?.links ?? []).map((l) => `<a class="nav-link" href="${escapeHtml(l.href)}">${escapeHtml(l.label)}</a>`).join('');
  const primary = config.navbar?.primary
    ? `<a class="button" href="${escapeHtml(config.navbar.primary.href)}">${escapeHtml(config.navbar.primary.label)}</a>`
    : '';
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
<link rel="icon" href="/images/favicon.png" type="image/png">
<link rel="stylesheet" href="/assets/style.css">
<script src="/assets/theme.js"></script>
<script type="module" src="/assets/app.js"></script>
</head>
<body>
<a class="skip" href="#content">Skip to content</a>
<header class="top"><div class="top-inner">
  <button type="button" class="icon-button menu" aria-label="Open navigation" aria-expanded="false" aria-controls="sidebar">${icon('menu')}</button>
  <a class="logo" href="/" aria-label="${escapeHtml(config.name)} Docs home"><img class="logo-light" src="/images/logo-light.png" alt="" width="120" height="25"><img class="logo-dark" src="/images/logo-dark.png" alt="" width="120" height="25"></a>
  <nav class="tabs-nav" aria-label="Sections">${tabs}</nav>
  <button type="button" class="search-button" data-search-open aria-haspopup="dialog">${icon('search')}<span>Search</span><kbd>/</kbd></button>
  <button type="button" class="icon-button" data-theme-toggle aria-label="Switch theme">${icon('moon', 'icon theme-dark')}${icon('sun', 'icon theme-light')}</button>
  ${links}${primary}
</div></header>
<div class="layout">
  <nav class="sidebar" id="sidebar" aria-label="${escapeHtml(page.tab)}"><div class="sidebar-tabs">${tabs}</div>${sidebar}</nav>
  <main id="content" tabindex="-1">
    <article>
      <p class="eyebrow">${escapeHtml(page.group)}</p>
      <h1>${escapeHtml(page.title)}</h1>
      ${page.description ? `<p class="lead">${escapeHtml(page.description)}</p>` : ''}
      ${page.html}
      ${pager}
    </article>
  </main>
  ${toc}
</div>
<footer class="bottom"><span>© ${new Date().getUTCFullYear()} ${escapeHtml(config.name)}</span>${Object.entries(config.footer?.socials ?? {})
    .map(([name, href]) => `<a href="${escapeHtml(href)}" rel="noopener">${escapeHtml(name[0].toUpperCase() + name.slice(1))}</a>`)
    .join('')}</footer>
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

export function notFound(config: SiteConfig): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Page not found · ${escapeHtml(config.name)} Docs</title><link rel="icon" href="/images/favicon.png" type="image/png"><link rel="stylesheet" href="/assets/style.css"><script src="/assets/theme.js"></script></head>
<body><main class="not-found"><h1>Page not found</h1><p>The page you asked for is not in the documentation.</p><p><a class="button" href="/">Documentation home</a></p></main></body></html>
`;
}
