/** The page format's parser (EA-262): frontmatter, components as tags at the start of a line, code left alone. */
import { describe, expect, it } from 'vitest';
import { dedent, parseAttrs, parseBody, parseFrontmatter, parsePage, PageError } from './mdx.ts';

describe('frontmatter', () => {
  it('reads quoted and bare values and where the body starts', () => {
    const { data, body, bodyLine } = parseFrontmatter('---\ntitle: "Why EasyAlert"\ndescription: \'Never miss\'\nicon: sparkles\n---\n\n# Hi\n', 'p.mdx');
    expect(data).toEqual({ title: 'Why EasyAlert', description: 'Never miss', icon: 'sparkles' });
    expect(body).toBe('\n# Hi\n');
    expect(bodyLine).toBe(6);
  });

  it('is optional, and a broken one names its line', () => {
    expect(parseFrontmatter('# Hi', 'p.mdx').data).toEqual({});
    expect(() => parseFrontmatter('---\ntitle: x\n', 'p.mdx')).toThrow('p.mdx:1: frontmatter is not closed');
    expect(() => parseFrontmatter('---\nnot a pair\n---\n', 'p.mdx')).toThrow('p.mdx:2:');
  });
});

describe('attributes', () => {
  it('reads strings, numbers, booleans and bare names', () => {
    expect(parseAttrs(' title="A > B" cols={3} open={true} label={"x"} wide', 'p.mdx', 1)).toEqual({
      title: 'A > B',
      cols: 3,
      open: true,
      label: 'x',
      wide: true,
    });
  });

  it('refuses expressions it cannot read', () => {
    expect(() => parseAttrs(' cols={a + b}', 'p.mdx', 7)).toThrow('p.mdx:7: only numbers');
  });
});

describe('body', () => {
  it('nests components and dedents their Markdown', () => {
    const nodes = parseBody('Intro\n\n<Steps>\n  <Step title="One">\n    - item\n  </Step>\n</Steps>\n', 'p.mdx');
    expect(nodes[0]).toEqual({ type: 'markdown', text: 'Intro' });
    const steps = nodes[1];
    expect(steps).toMatchObject({ type: 'component', name: 'Steps', line: 3 });
    expect(steps.type === 'component' && steps.children[0]).toMatchObject({
      name: 'Step',
      attrs: { title: 'One' },
      children: [{ type: 'markdown', text: '- item' }],
    });
  });

  it('reads a tag over several lines and content on the tag line', () => {
    const nodes = parseBody('<CardGroup cols={2}>\n  <Card\n    title="Zabbix"\n    icon="z"\n  >\n    Text\n  </Card>\n</CardGroup>\n<Note>Short.</Note>\n', 'p.mdx');
    expect(nodes[0]).toMatchObject({ name: 'CardGroup', attrs: { cols: 2 }, children: [{ name: 'Card', attrs: { title: 'Zabbix', icon: 'z' } }] });
    expect(nodes[1]).toMatchObject({ name: 'Note', children: [{ type: 'markdown', text: 'Short.' }] });
  });

  it('never reads a tag inside code', () => {
    const nodes = parseBody('```bash\n<Steps>\ncurl -H "Authorization: Bearer <YOUR_TOKEN>"\n```\nUse `<Card>` here.', 'p.mdx');
    expect(nodes).toEqual([{ type: 'markdown', text: '```bash\n<Steps>\ncurl -H "Authorization: Bearer <YOUR_TOKEN>"\n```\nUse `<Card>` here.' }]);
  });

  it('keeps a longer fence open until a fence as long closes it', () => {
    const nodes = parseBody('````md\n```\n<Steps>\n```\n````\n<Note>x</Note>', 'p.mdx');
    expect(nodes.map((n) => n.type)).toEqual(['markdown', 'component']);
  });

  it('stops at an unknown component, a wrong or missing closing tag, and an open code block', () => {
    expect(() => parseBody('a\n<Tips>\nx\n</Tips>', 'r.mdx', 330)).toThrow(new PageError('r.mdx', 331, 'unknown component <Tips>'));
    expect(() => parseBody('<Steps>\n</Tabs>', 'p.mdx')).toThrow('</Tabs> closes <Steps>');
    expect(() => parseBody('</Steps>', 'p.mdx')).toThrow('closes nothing');
    expect(() => parseBody('<Steps>\nx', 'p.mdx')).toThrow('<Steps> is not closed');
    expect(() => parseBody('```\ncode', 'p.mdx')).toThrow('a code block is not closed');
    expect(() => parseBody('<Card\n  title="x"', 'p.mdx')).toThrow('<Card> is not closed with >');
  });

  it('allows a self-closing component and nothing after it', () => {
    expect(parseBody('<Card title="x" />', 'p.mdx')).toMatchObject([{ name: 'Card', children: [] }]);
    expect(() => parseBody('<Card title="x" /> text', 'p.mdx')).toThrow('text after');
  });
});

describe('dedent and parsePage', () => {
  it('removes the common indentation only', () => {
    expect(dedent('\n    a\n      b\n\n    c\n')).toBe('a\n  b\n\nc');
  });

  it('gives the frontmatter and the tree, with body lines counted from the file', () => {
    const page = parsePage('---\ntitle: T\n---\n<Tip>\nx\n</Tip>\n', 'p.mdx');
    expect(page.frontmatter.title).toBe('T');
    expect(page.body[0]).toMatchObject({ name: 'Tip', line: 4 });
  });
});
