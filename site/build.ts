/**
 * docs.easyalert.io's build (EA-262): `npm run build` turns docs.json and the .mdx pages into a static site in dist/.
 *
 * It stops, listing every problem at once, when a page is not in docs.json (or docs.json names a missing page), a page
 * has no title, a tag is not a known component, an icon is not mapped, or an internal link reaches no page or heading.
 * Output: one .html per page at its address (served as /path), 404.html, the API reference from
 * api-reference/openapi.json, search-index.json, sitemap.xml, robots.txt, and the assets (style, script, Inter and Geist
 * Mono fonts, images). Nothing in dist/ loads from another host.
 */
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHighlighter } from 'shiki';
import { parsePage, PageError } from './mdx.ts';
import { createMarkdown, Renderer, type Heading, type Highlight } from './render.ts';
import { fileOf, readNavigation, urlOf, neighbours, type SiteConfig } from './nav.ts';
import { brokenLinks, type PageLinks, type Target } from './links.ts';
import { entriesOf, type SearchEntry } from './search.ts';
import { operations } from './openapi.ts';
import { icon } from './icons.ts';
import { layout, notFound, redirect, SITE_URL, type PageView } from './template.ts';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['node_modules', 'dist', 'coverage', 'snippets', 'site', 'scripts', '.git']);

/** shiki 4 (https://shiki.style/guide/dual-themes): light colours inline, dark ones as --shiki-dark */
export const LANGS = ['bash', 'json', 'yaml', 'python', 'javascript', 'typescript', 'powershell', 'go', 'http', 'shell'];
const ALIASES: Record<string, string> = { sh: 'bash', js: 'javascript', ts: 'typescript', yml: 'yaml', curl: 'bash', console: 'bash' };

export async function createHighlight(): Promise<Highlight> {
  const highlighter = await createHighlighter({ themes: ['github-light', 'github-dark'], langs: LANGS });
  return (code, lang) => {
    const name = ALIASES[lang] ?? lang;
    return highlighter.codeToHtml(code, {
      lang: LANGS.includes(name) ? name : 'text',
      themes: { light: 'github-light', dark: 'github-dark' },
      defaultColor: 'light',
    });
  };
}

/** The .mdx pages under `root`, as page paths relative to it */
function mdxFiles(root: string, dir = root): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (!SKIP_DIRS.has(name)) out.push(...mdxFiles(root, full));
    } else if (name.endsWith('.mdx')) out.push(relative(root, full).split(sep).join('/').replace(/\.mdx$/, ''));
  }
  return out;
}

function headingsOf(html: string): Heading[] {
  return [...html.matchAll(/<h([23]) id="([^"]+)"[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => ({
    level: Number(m[1]) as 2 | 3,
    id: m[2],
    text: m[3].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(),
  }));
}

function staticFiles(dir: string, base = ''): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? staticFiles(full, `${base}/${name}`) : [`${base}/${name}`];
  });
}

export interface BuildResult {
  pages: number;
  errors: string[];
}

export async function build(root = ROOT, out = join(root, 'dist')): Promise<BuildResult> {
  const config = JSON.parse(readFileSync(join(root, 'docs.json'), 'utf8')) as SiteConfig;
  const errors: string[] = [];
  const renderer = new Renderer(await createHighlight());

  // the API reference joins the navigation as its own tab
  const specFile = join(root, 'api-reference', 'openapi.json');
  const apiOps = config.api && existsSync(specFile) ? operations(JSON.parse(readFileSync(specFile, 'utf8')), createMarkdown(() => '')) : [];
  if (config.api && apiOps.length) {
    config.navigation.tabs.push({ tab: config.api.tab, groups: [{ group: config.api.group, pages: apiOps.map((o) => o.page) }] });
  }
  const nav = readNavigation(config);
  const listed = new Set(nav.pages.map((p) => p.path));
  const onDisk = new Set(mdxFiles(root));
  for (const path of onDisk) if (!listed.has(path)) errors.push(`${path}.mdx is not in docs.json`);

  const titles = new Map<string, string>();
  /** a page's frontmatter icon, drawn before its title in the sidebar */
  const icons = new Map<string, string>();
  const rendered = new Map<string, { title: string; description: string; html: string; headings: Heading[]; links: string[] }>();
  for (const op of apiOps) {
    titles.set(op.page, op.title);
    rendered.set(op.page, { title: op.title, description: `${op.method.toUpperCase()} ${op.path}`, html: op.html, headings: headingsOf(op.html), links: [] });
  }
  for (const page of nav.pages) {
    if (rendered.has(page.path)) continue;
    const file = `${page.path}.mdx`;
    if (!onDisk.has(page.path)) {
      errors.push(`docs.json lists ${page.path}, but ${file} does not exist`);
      continue;
    }
    try {
      const parsed = parsePage(readFileSync(join(root, file), 'utf8'), file);
      if (!parsed.frontmatter.title) throw new PageError(file, 1, 'the frontmatter has no title');
      const result = renderer.render(parsed.body, file);
      titles.set(page.path, parsed.frontmatter.title);
      const pageIcon = parsed.frontmatter.icon;
      if (pageIcon) {
        try {
          icon(pageIcon);
        } catch (error) {
          throw new PageError(file, 1, `the frontmatter's icon: ${(error as Error).message}`);
        }
        icons.set(page.path, pageIcon);
      }
      rendered.set(page.path, { title: parsed.frontmatter.title, description: parsed.frontmatter.description ?? '', ...result });
    } catch (error) {
      errors.push((error as Error).message);
    }
  }

  const files = new Set(['images', 'assets'].flatMap((d) => staticFiles(join(root, d), `/${d}`)));
  const pageLinks: PageLinks[] = [...rendered].map(([path, r]) => ({ path, links: r.links }));
  const targets: Target[] = [...rendered].map(([path, r]) => ({ url: urlOf(path), ids: new Set(r.headings.map((h) => h.id).concat(idsOf(r.html))) }));
  const redirects = config.redirects ?? [];
  for (const r of redirects) {
    if (!/^\/[a-z0-9][a-z0-9/-]*$/.test(r.source)) errors.push(`docs.json redirect: "${r.source}" is not an address`);
    else if (listed.has(r.source.slice(1))) errors.push(`docs.json redirect: ${r.source} is a page`);
  }
  pageLinks.push({ path: 'docs.json redirects', links: redirects.map((r) => r.destination) });
  errors.push(...brokenLinks(pageLinks, targets, files).map((b) => `broken link: ${b}`));
  if (errors.length) return { pages: 0, errors };

  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const version = assetVersion();
  const search: SearchEntry[] = [];
  for (const page of nav.pages) {
    const r = rendered.get(page.path)!;
    const { prev, next } = neighbours(nav, page.path);
    const view: PageView = {
      path: page.path,
      url: page.url,
      title: r.title,
      description: r.description,
      group: page.group,
      tab: page.tab,
      html: r.html,
      headings: r.headings,
      prev: prev && { ...prev, title: titles.get(prev.path) ?? prev.path },
      next: next && { ...next, title: titles.get(next.path) ?? next.path },
    };
    const target = join(out, fileOf(page.path));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, layout(view, nav, config, titles, icons, version));
    search.push(...entriesOf(r.title, page.url, r.html));
  }
  for (const r of redirects) {
    const target = join(out, fileOf(r.source.slice(1)));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, redirect(r.destination));
  }
  writeFileSync(join(out, '404.html'), notFound(config, version));
  writeFileSync(join(out, 'search-index.json'), JSON.stringify(search));
  writeFileSync(
    join(out, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${nav.pages
      .map((p) => `  <url><loc>${SITE_URL}${p.url}</loc></url>`)
      .join('\n')}\n</urlset>\n`,
  );
  writeFileSync(join(out, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`);
  copyAssets(root, out, version);
  return { pages: nav.pages.length, errors: [] };
}

/** ids the page's HTML holds besides headings (tab panels, API response anchors) */
function idsOf(html: string): string[] {
  return [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
}

/** The assets' version: a hash of the generator's own files, so it changes exactly when one of them does */
export function assetVersion(): string {
  const hash = createHash('sha256');
  const dir = join(ROOT, 'site', 'assets');
  for (const name of readdirSync(dir).sort()) hash.update(name).update(readFileSync(join(dir, name)));
  hash.update(readFileSync(join(ROOT, 'site', 'search.ts')));
  return hash.digest('hex').slice(0, 10);
}

/** The content's images, then the generator's own files (from ROOT, wherever the content is) */
function copyAssets(root: string, out: string, version: string): void {
  if (existsSync(join(root, 'images'))) cpSync(join(root, 'images'), join(out, 'images'), { recursive: true });
  const assets = join(out, 'assets');
  mkdirSync(join(assets, 'fonts'), { recursive: true });
  cpSync(join(ROOT, 'site', 'assets'), assets, { recursive: true });
  // the ranking the unit tests check, as the browser's module (Node's own type stripping, no bundler)
  writeFileSync(join(assets, 'search.js'), stripTypeScriptTypes(readFileSync(join(ROOT, 'site', 'search.ts'), 'utf8')));
  // app.js imports search.js: the same version, so a new ranking is not served from a cache either
  const app = join(assets, 'app.js');
  writeFileSync(app, readFileSync(app, 'utf8').replace("from '/assets/search.js'", `from '/assets/search.js?v=${version}'`));
  // the geist package exports no package.json (its exports map), so its files are read from node_modules
  const geist = join(ROOT, 'node_modules', 'geist', 'dist', 'fonts');
  // Inter, the text face (Mintlify's, which the site looked like before EA-262): Latin and Latin Extended (Turkish names)
  const inter = join(ROOT, 'node_modules', '@fontsource-variable', 'inter', 'files');
  for (const subset of ['latin', 'latin-ext']) cpSync(join(inter, `inter-${subset}-wght-normal.woff2`), join(assets, 'fonts', `Inter-${subset}.woff2`));
  cpSync(join(geist, 'geist-mono', 'GeistMono-Variable.woff2'), join(assets, 'fonts', 'GeistMono-Variable.woff2'));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const started = Date.now();
  const result = await build();
  if (result.errors.length) {
    console.error(`docs build failed, ${result.errors.length} problem(s):\n${result.errors.map((e) => `  - ${e}`).join('\n')}`);
    process.exit(1);
  }
  console.log(`docs built: ${result.pages} pages in ${Date.now() - started} ms → dist/`);
}
