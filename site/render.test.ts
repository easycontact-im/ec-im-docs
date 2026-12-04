/** Pages to HTML (EA-262): components, headings and links, no raw HTML from a page. */
import { describe, expect, it } from 'vitest';
import { parseBody } from './mdx.ts';
import { codeBlock, escapeHtml, Renderer, slug } from './render.ts';

const highlight = (code: string, lang: string) => `<pre data-lang="${lang}">${escapeHtml(code)}</pre>`;
const render = (body: string) => new Renderer(highlight).render(parseBody(body, 'p.mdx'), 'p.mdx');

describe('Markdown', () => {
  it('gives headings unique ids and lists h2/h3 for the table of contents', () => {
    const page = render('## Set `up` **now**\n\n### Steps\n\n## Set up now\n\n#### Deep');
    expect(page.headings).toEqual([
      { level: 2, text: 'Set up now', id: 'set-up-now' },
      { level: 3, text: 'Steps', id: 'steps' },
      { level: 2, text: 'Set up now', id: 'set-up-now-1' },
    ]);
    expect(page.html).toContain('<h4 id="deep">');
  });

  it('collects every link and image, and opens external links in a new tab', () => {
    const page = render('[a](/quickstart) [b](https://example.com) ![c](/images/x.png)');
    expect(page.links).toEqual(['/quickstart', 'https://example.com', '/images/x.png']);
    expect(page.html).toContain('href="https://example.com" rel="noopener" target="_blank"');
    expect(page.html).not.toContain('href="/quickstart" rel');
  });

  it('escapes raw HTML a page writes', () => {
    expect(render('Hi <script>alert(1)</script>').html).toContain('&lt;script&gt;');
  });

  it('wraps tables and highlights code with its language and title', () => {
    const page = render('| a | b |\n|---|---|\n| 1 | 2 |\n\n```json config.json\n{"a": 1}\n```');
    expect(page.html).toContain('<div class="table-wrap"><table>');
    expect(page.html).toContain('<div class="code-head"><span>config.json</span></div>');
    expect(page.html).toContain('<pre data-lang="json">{&quot;a&quot;: 1}</pre>');
    expect(page.html).toContain('data-copy');
  });

  it('highlights an indented code block too', () => {
    expect(render('Text\n\n    plain code').html).toContain('<pre data-lang="">plain code</pre>');
  });
});

describe('components', () => {
  it('draws callouts, steps and cards; a card with href is a link and is checked', () => {
    const page = render(
      '<Warning>Careful</Warning>\n<Steps>\n<Step title="One">Do **it**</Step>\n</Steps>\n<CardGroup cols={9}>\n<Card title="Docs" icon="book" href="/quickstart">Read</Card>\n<Card title="Z" icon="z">Zabbix</Card>\n</CardGroup>',
    );
    expect(page.html).toContain('<aside class="callout callout-warning" role="note" aria-label="Warning">');
    expect(page.html).toContain('<li class="step"><div class="step-title">One</div><div class="step-body"><p>Do <strong>it</strong></p>');
    expect(page.html).toContain('<div class="cards cols-4">'); // cols is capped at 4
    expect(page.html).toContain('<a class="card card-link" href="/quickstart">');
    expect(page.html).toContain('icon-letter');
    expect(page.links).toEqual(['/quickstart']);
  });

  it('draws accordions as <details> and tabs that read without the script', () => {
    const page = render('<AccordionGroup>\n<Accordion title="Q" icon="bolt">A</Accordion>\n</AccordionGroup>\n<Tabs>\n<Tab title="One">1</Tab>\n<Tab title="Two">2</Tab>\n</Tabs>');
    expect(page.html).toContain('<details class="accordion"><summary>');
    expect(page.html).toContain('role="tab" id="tab-1-0" aria-controls="panel-1-0" aria-selected="true" tabindex="0">One</button>');
    expect(page.html).toContain('<div role="tabpanel" id="panel-1-1" aria-labelledby="tab-1-1" tabindex="0" hidden><div class="tab-title">Two</div>');
  });

  it('stops at a missing title, an unmapped icon, a stray child or a component out of place', () => {
    expect(() => render('<Steps>\n<Step>x</Step>\n</Steps>')).toThrow('p.mdx:2: <Step> needs title');
    expect(() => render('<Card title="x" icon="no-such-icon">y</Card>')).toThrow('no Lucide icon is mapped for "no-such-icon"');
    expect(() => render('<Steps>\ntext\n</Steps>')).toThrow('<Steps> holds only <Step> elements');
    expect(() => render('<Tab title="x">y</Tab>')).toThrow('<Tab> is not allowed here');
  });
});

describe('helpers', () => {
  it('slugs like GitHub and numbers repeats', () => {
    const seen = new Map<string, number>();
    // allow-non-english: accents go, letters stay (as GitHub's ids); the dotless i is a letter of its own
    expect([slug('Çağrı & SMS!', seen), slug('Çağrı & SMS!', seen), slug('***', seen)]).toEqual(['cagrı-sms', 'cagrı-sms-1', 'section']); // allow-non-english: Unicode test data
  });

  it('names a code block with no language nothing', () => {
    expect(codeBlock('x', '', '', highlight)).not.toContain('code-head');
  });
});
