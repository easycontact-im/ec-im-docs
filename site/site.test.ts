/** Navigation, the link check, search, icons and the API reference (EA-262). */
import { describe, expect, it } from 'vitest';
import markdownit from 'markdown-it';
import { fileOf, neighbours, readNavigation, urlOf, NavError, type SiteConfig } from './nav.ts';
import { brokenLinks } from './links.ts';
import { entriesOf, rank, textOf, tokens } from './search.ts';
import { icon, ICONS, UnknownIconError } from './icons.ts';
import { fields, operations, requiredFirst, typeOf } from './openapi.ts';

const config = (tabs: SiteConfig['navigation']['tabs']): SiteConfig => ({ name: 'EasyAlert', navigation: { tabs } });

describe('navigation', () => {
  const nav = readNavigation(
    config([
      { tab: 'Incidents', groups: [{ group: 'Start', pages: ['index', 'quickstart'] }, { group: 'Guides', pages: ['guides/teams'] }] },
      { tab: 'Automation', pages: ['overview'] },
    ]),
  );

  it('keeps the Mintlify addresses: "/" + path, index at /, written as path.html', () => {
    expect(nav.pages.map((p) => p.url)).toEqual(['/', '/quickstart', '/guides/teams', '/overview']);
    expect([urlOf('index'), fileOf('guides/teams')]).toEqual(['/', 'guides/teams.html']);
  });

  it('gives a tab of plain pages one group named after it, and each tab its first page', () => {
    expect(nav.tabs[1]).toMatchObject({ tab: 'Automation', url: '/overview', groups: [{ group: 'Automation' }] });
  });

  it('links each page to the one before and after, across tabs', () => {
    expect(neighbours(nav, 'guides/teams')).toMatchObject({ prev: { path: 'quickstart' }, next: { path: 'overview' } });
    expect(neighbours(nav, 'index').prev).toBeUndefined();
    expect(neighbours(nav, 'overview').next).toBeUndefined();
  });

  it('refuses a page listed twice, a path with .mdx and an empty tab', () => {
    expect(() => readNavigation(config([{ tab: 'A', pages: ['x', 'x'] }]))).toThrow(NavError);
    expect(() => readNavigation(config([{ tab: 'A', pages: ['x.mdx'] }]))).toThrow('is not a page path');
    expect(() => readNavigation(config([{ tab: 'A', pages: [] }]))).toThrow('has no pages');
  });
});

describe('link check', () => {
  const targets = [
    { url: '/', ids: new Set(['top']) },
    { url: '/quickstart', ids: new Set(['install']) },
  ];
  const files = new Set(['/images/logo.png']);

  it('passes pages, headings, files and external links', () => {
    const links = ['/quickstart', '/quickstart#install', '/quickstart/', '#top', '/images/logo.png', 'https://x.test', 'mailto:a@b.test'];
    expect(brokenLinks([{ path: 'index', links }], targets, files)).toEqual([]);
  });

  it('names every broken one with its page and the reason', () => {
    const links = ['/guides/automation/agents', '/quickstart#nope', '#nope', 'quickstart', 'javascript:alert(1)', ''];
    expect(brokenLinks([{ path: 'index', links }], targets, files)).toEqual([
      'index → /guides/automation/agents (no such page)',
      'index → /quickstart#nope (no such heading on that page)',
      'index → #nope (no such heading on this page)',
      'index → quickstart (internal links start with /)',
      'index → javascript:alert(1) (scheme not allowed)',
      'index →  (empty link)',
    ]);
  });
});

describe('search', () => {
  const html = '<p>Route &amp; notify.</p><h2 id="teams">Teams</h2><p>Add <code>members</code>.</p><h3 id="roles">Roles</h3><p>Owner or member.</p><svg><path/></svg>';

  it('makes one entry for the opening text and one per section', () => {
    expect(entriesOf('Teams', '/guides/teams', html)).toEqual([
      { t: 'Teams', h: '', u: '/guides/teams', x: 'Route & notify.' },
      { t: 'Teams', h: 'Teams', u: '/guides/teams#teams', x: 'Add members .' },
      { t: 'Teams', h: 'Roles', u: '/guides/teams#roles', x: 'Owner or member.' },
    ]);
    expect(textOf('<button>Copy</button>a &lt;b&gt; &quot;c&quot; &#39;d&#39;')).toBe(`a <b> "c" 'd'`);
  });

  it('keeps every word of the query, ranks headings and titles first, ignores one-letter words', () => {
    const entries = [
      { t: 'Schedules', h: 'Overrides', u: '/s#o', x: 'Who is on call during a holiday' },
      { t: 'Teams', h: 'On-call members', u: '/t#m', x: 'A team has members' },
      { t: 'Escalation', h: '', u: '/e', x: 'Calls the on-call person, then the team' },
    ];
    expect(rank(entries, 'on-call').map((e) => e.u)).toEqual(['/t#m', '/s#o', '/e']);
    expect(rank(entries, 'team members').map((e) => e.u)).toEqual(['/t#m']);
    expect(rank(entries, 'a')).toEqual([]);
    expect(tokens('Step 2: E-mail')).toEqual(['step', '2', 'mail']);
  });
});

describe('icons', () => {
  it('inlines a Lucide SVG, hidden from screen readers, with the given class', () => {
    const svg = icon('bell', 'icon card-icon');
    expect(svg).toMatch(/^<svg aria-hidden="true" focusable="false"/);
    expect(svg).toContain('class="icon card-icon"');
    expect(svg).not.toContain('<!--');
  });

  it('draws a single letter as a badge and refuses an unmapped name', () => {
    expect(icon('z')).toContain('>Z</span>');
    expect(() => icon('no-such')).toThrow(UnknownIconError);
    expect(Object.keys(ICONS).length).toBeGreaterThan(130);
  });
});

describe('API reference', () => {
  const spec = {
    paths: {
      '/api/v1/webhooks/ingest/{webhookToken}': {
        post: {
          summary: 'Receive webhook payload',
          description: 'Send an alert.\n\n    **Authentication**: the token in the URL',
          parameters: [{ in: 'path', name: 'webhookToken', required: true, schema: { type: 'string' } }, { $ref: '#/components/parameters/Key' }],
          requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Alert' } } } },
          responses: {
            '200': { description: 'Successful Response', content: { 'application/json': { schema: { $ref: '#/components/schemas/Result' } } } },
            '422': { description: 'Validation Error' },
          },
        },
      },
    },
    components: {
      parameters: { Key: { in: 'header', name: 'X-Idempotency-Key', required: false, schema: { anyOf: [{ type: 'string' }, { type: 'null' }] } } },
      schemas: {
        Alert: {
          type: 'object',
          required: ['title', 'tags'],
          properties: {
            title: { type: 'string', description: 'The **alert** title' },
            severity: { enum: ['critical', 'ok'] },
            tags: { anyOf: [{ type: 'array', items: { type: 'string' } }, { type: 'null' }] },
            source: { $ref: '#/components/schemas/Source' },
          },
        },
        Source: { type: 'object', properties: { name: { type: 'string', format: 'uri' }, parent: { $ref: '#/components/schemas/Source' } } },
        Result: { type: 'object', properties: { success: { type: 'boolean' } } },
      },
    },
  };
  const md = markdownit();

  it('makes one page per operation, under api-reference/, with its parameters, body and responses', () => {
    const [op] = operations(spec, md);
    expect(op).toMatchObject({ method: 'post', page: 'api-reference/receive-webhook-payload', title: 'Receive webhook payload' });
    expect(op.html).toContain('<span class="method method-post">POST</span><code>/api/v1/webhooks/ingest/{webhookToken}</code>');
    expect(op.html).toContain('<strong>Authentication</strong>'); // the description's indentation is not a code block
    expect(op.html).toContain('<h2 id="path-parameters">Path parameters</h2>');
    expect(op.html).toContain('<h2 id="header-parameters">Header parameters</h2>');
    expect(op.html).toContain('<h3 id="response-422"><span class="status status-4">422</span> Validation Error</h3>');
  });

  it('reads types, optional nulls, enums and nested objects (a recursive one once)', () => {
    expect(typeOf(spec, { anyOf: [{ type: 'string' }, { type: 'null' }] })).toEqual({ type: 'string', nullable: true });
    const rows = fields(spec, { $ref: '#/components/schemas/Alert' });
    expect(rows.map((r) => [r.name, r.type, r.required])).toEqual([
      ['title', 'string', true],
      ['severity', '"critical" | "ok"', false],
      ['tags', 'array of string', false], // required, but null is allowed
      ['source', 'object', false],
      ['source.name', 'string (uri)', false],
      ['source.parent', 'object', false],
      ['source.parent.name', 'string (uri)', false],
      ['source.parent.parent', 'object', false],
    ]);
  });

  it('lists required fields first, each group in its own order', () => {
    const row = (name: string, required: boolean) => ({ name, type: 'string', required, description: '' });
    expect(requiredFirst([row('a', false), row('b', true), row('c', false), row('d', true)]).map((r) => r.name)).toEqual(['b', 'd', 'a', 'c']);
  });

  it('refuses a $ref it cannot follow', () => {
    expect(() => fields(spec, { $ref: '#/components/schemas/Missing' })).toThrow('unresolved $ref');
    expect(() => fields(spec, { $ref: 'other.json#/x' })).toThrow('only local $refs');
  });
});
