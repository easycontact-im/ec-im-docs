/**
 * The whole build on a small site in a temporary folder (EA-262): what it writes, and that it refuses to write
 * anything when a page is missing, unlisted or holds a broken link. Then the server serves it as nginx does.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { build } from './build.ts';
import { resolveFile, serve } from './serve.ts';

let dir: string;

function site(pages: Record<string, string>, docs: object): string {
  const root = mkdtempSync(join(dir, 'site-'));
  for (const [path, text] of Object.entries(pages)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, `${path}.mdx`), text);
  }
  mkdirSync(join(root, 'images'));
  writeFileSync(join(root, 'images', 'logo-light.png'), 'png');
  writeFileSync(join(root, 'docs.json'), JSON.stringify({ name: 'EasyAlert', ...docs }));
  return root;
}

const NAV = { navigation: { tabs: [{ tab: 'Docs', groups: [{ group: 'Start', pages: ['index', 'guides/teams'] }] }] } };
const INDEX = '---\ntitle: "Home"\ndescription: "Start here"\n---\n\nSee [teams](/guides/teams#roles).\n\n```bash\necho hi\n```\n';
const TEAMS = '---\ntitle: Teams\nicon: users\n---\n\n## Roles\n\n<Note>Owners manage.</Note>\n\n![logo](/images/logo-light.png)\n';

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'ea-docs-'));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('build', () => {
  it('writes every page at its address, the 404, the search index, the sitemap and the assets', async () => {
    const root = site({ index: INDEX, 'guides/teams': TEAMS }, NAV);
    const out = join(root, 'dist');
    expect(await build(root, out)).toEqual({ pages: 2, errors: [] });
    const home = readFileSync(join(out, 'index.html'), 'utf8');
    expect(home).toContain('<title>EasyAlert Docs</title>');
    expect(home).toContain('<link rel="canonical" href="https://docs.easyalert.io/">');
    expect(home).toContain('<a class="next" href="/guides/teams"><span class="sr-only">Next: </span>Teams<svg');
    expect(home).toContain('--shiki-dark'); // shiki's dual themes
    // the assets' addresses carry the build's version: a deploy is not shown with a cached style sheet
    const version = home.match(/\/assets\/style\.css\?v=([0-9a-f]{10})"/)?.[1];
    expect(version).toBeDefined();
    expect(home).toContain(`<script type="module" src="/assets/app.js?v=${version}">`);
    expect(readFileSync(join(out, '404.html'), 'utf8')).toContain(`/assets/style.css?v=${version}`);
    expect(readFileSync(join(out, 'assets', 'app.js'), 'utf8')).toContain(`from '/assets/search.js?v=${version}'`);
    const teams = readFileSync(join(out, 'guides', 'teams.html'), 'utf8');
    expect(teams).toContain('<title>Teams · EasyAlert Docs</title>');
    // the sidebar draws a page's frontmatter icon before its title; a page without one has none
    expect(teams).toMatch(/<a href="\/guides\/teams" aria-current="page"><svg [^>]*class="icon nav-icon"[\s\S]*?<\/svg><span>Teams<\/span><\/a>/);
    expect(teams).toContain('<a href="/"><span>Home</span></a>');
    expect(teams).toContain('<li class="toc-2"><a href="#roles">Roles</a></li>');
    expect(JSON.parse(readFileSync(join(out, 'search-index.json'), 'utf8'))).toContainEqual({ t: 'Teams', h: 'Roles', u: '/guides/teams#roles', x: 'Owners manage.' });
    expect(readFileSync(join(out, 'sitemap.xml'), 'utf8')).toContain('<loc>https://docs.easyalert.io/guides/teams</loc>');
    for (const file of ['404.html', 'robots.txt', 'assets/style.css', 'assets/app.js', 'assets/search.js', 'assets/fonts/Inter-latin.woff2', 'assets/fonts/Inter-latin-ext.woff2', 'assets/fonts/GeistMono-Variable.woff2', 'images/logo-light.png']) {
      expect(existsSync(join(out, file)), file).toBe(true);
    }
    // the browser's search module is search.ts without its types
    expect(readFileSync(join(out, 'assets', 'search.js'), 'utf8')).toMatch(/export function rank\(entries\s*, query\s*, limit = 12\)/);
  });

  it('adds the API reference as its own tab', async () => {
    const root = site({ index: INDEX.replace('[teams](/guides/teams#roles)', '[API](/api-reference/ping)'), 'guides/teams': TEAMS }, { ...NAV, api: { tab: 'API Reference', group: 'Endpoints' } });
    mkdirSync(join(root, 'api-reference'));
    writeFileSync(join(root, 'api-reference', 'openapi.json'), JSON.stringify({ paths: { '/api/v1/ping': { get: { summary: 'Ping', responses: { '200': { description: 'OK' } } } } } }));
    expect(await build(root, join(root, 'dist'))).toEqual({ pages: 3, errors: [] });
    expect(readFileSync(join(root, 'dist', 'api-reference', 'ping.html'), 'utf8')).toContain('<a href="/api-reference/ping" aria-current="true">API Reference</a>');
  });

  it('writes nothing and lists every problem when the site is not whole', async () => {
    const root = site(
      { index: INDEX.replace('/guides/teams#roles', '/guides/teams#nope'), 'guides/teams': '---\ndescription: x\n---\n<Tips>\nx\n</Tips>\n', stray: '---\ntitle: S\n---\n' },
      { navigation: { tabs: [{ tab: 'Docs', pages: ['index', 'guides/teams', 'missing'] }] } },
    );
    const result = await build(root, join(root, 'dist'));
    expect(result.pages).toBe(0);
    expect(result.errors).toEqual([
      'stray.mdx is not in docs.json',
      'guides/teams.mdx:4: unknown component <Tips>',
      'docs.json lists missing, but missing.mdx does not exist',
      'broken link: index → /guides/teams#nope (no such page)',
    ]);
    expect(existsSync(join(root, 'dist'))).toBe(false);
  });

  it('answers a moved address with its new page, and checks where it goes', async () => {
    const root = site({ index: INDEX, 'guides/teams': TEAMS }, { ...NAV, redirects: [{ source: '/teams', destination: '/guides/teams' }] });
    expect(await build(root, join(root, 'dist'))).toEqual({ pages: 2, errors: [] });
    const moved = readFileSync(join(root, 'dist', 'teams.html'), 'utf8');
    expect(moved).toContain('<meta http-equiv="refresh" content="0; url=/guides/teams">');
    expect(moved).toContain('<link rel="canonical" href="https://docs.easyalert.io/guides/teams">');

    const bad = site({ index: INDEX, 'guides/teams': TEAMS }, { ...NAV, redirects: [{ source: '/guides/teams', destination: '/nowhere' }, { source: 'x', destination: '/' }] });
    expect((await build(bad, join(bad, 'dist'))).errors).toEqual([
      'docs.json redirect: /guides/teams is a page',
      'docs.json redirect: "x" is not an address',
      'broken link: docs.json redirects → /nowhere (no such page)',
    ]);
  });

  it('refuses a page whose frontmatter names an icon it cannot draw', async () => {
    const root = site({ index: INDEX.replace('title: "Home"', 'title: "Home"\nicon: no-such-icon'), 'guides/teams': TEAMS }, NAV);
    expect((await build(root, join(root, 'dist'))).errors).toEqual([
      'index.mdx:1: the frontmatter\'s icon: no Lucide icon is mapped for "no-such-icon" (site/icons.ts)',
    ]);
  });

  it('refuses a page without a title', async () => {
    const root = site({ index: '# no frontmatter', 'guides/teams': TEAMS }, NAV);
    expect((await build(root, join(root, 'dist'))).errors).toEqual(['index.mdx:1: the frontmatter has no title']);
  });
});

describe('serve', () => {
  let out: string;
  let base: string;
  let close: () => void;

  beforeAll(async () => {
    const root = site({ index: INDEX, 'guides/teams': TEAMS }, NAV);
    out = join(root, 'dist');
    await build(root, out);
    const server = serve(out, 0);
    await new Promise((r) => server.once('listening', r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    close = () => server.close();
  });
  afterAll(() => close());

  it('serves /path as path.html, files as themselves, and 404.html with 404', async () => {
    const page = await fetch(`${base}/guides/teams`);
    expect([page.status, page.headers.get('content-type')]).toEqual([200, 'text/html; charset=utf-8']);
    expect((await fetch(`${base}/`)).status).toBe(200);
    expect((await fetch(`${base}/assets/style.css`)).headers.get('content-type')).toBe('text/css; charset=utf-8');
    const missing = await fetch(`${base}/nope`);
    expect([missing.status, (await missing.text()).includes('Page not found')]).toEqual([404, true]);
    expect((await fetch(`${base}/`, { method: 'POST' })).status).toBe(405);
    expect((await fetch(`${base}/guides/teams`, { method: 'HEAD' })).status).toBe(200);
  });

  it('never serves a file outside dist', () => {
    expect(resolveFile(out, '/../docs.json')).toBeNull();
    expect(resolveFile(out, '/..%2fdocs.json')).toBeNull();
    expect(resolveFile(out, '/%E0%A4%A')).toBeNull(); // not decodable
    expect(resolveFile(out, '/a%00b')).toBeNull();
    expect(resolveFile(out, '/guides/teams/')).toMatch(/teams\.html$/);
  });
});
