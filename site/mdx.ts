/**
 * The page format (EA-262): YAML-like frontmatter, then Markdown with block components written as tags at the start of
 * a line (`<Steps>`, `<Card title="…" icon="…">`, `</Card>`). This is the subset of MDX our pages use (the format they
 * were written in for Mintlify); there are no imports, expressions or inline components.
 *
 * A component's tag may span lines (attributes one per line) or hold its content on the same line
 * (`<Step title="Save">Click **Save**</Step>`). Fenced code and inline code are never read as tags, so a placeholder
 * like `<YOUR_API_KEY>` stays text. A tag that is not a known component stops the build with its file and line.
 */

export type AttrValue = string | number | boolean;

export interface MarkdownNode {
  type: 'markdown';
  text: string;
}

export interface ComponentNode {
  type: 'component';
  name: string;
  attrs: Record<string, AttrValue>;
  children: Node[];
  line: number;
}

export type Node = MarkdownNode | ComponentNode;

export interface ParsedPage {
  frontmatter: Record<string, string>;
  body: Node[];
}

export const COMPONENTS = new Set([
  'Accordion',
  'AccordionGroup',
  'Card',
  'CardGroup',
  'Info',
  'Note',
  'Step',
  'Steps',
  'Tab',
  'Tabs',
  'Tip',
  'Warning',
]);

export class PageError extends Error {
  constructor(file: string, line: number, message: string) {
    super(`${file}:${line}: ${message}`);
    this.name = 'PageError';
  }
}

/** `---` key: "value" lines `---`; quotes are optional, `#` starts no comment inside quotes */
export function parseFrontmatter(source: string, file: string): { data: Record<string, string>; body: string; bodyLine: number } {
  const unmarked = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source; // a byte-order mark
  const text = unmarked.replace(/\r\n?/g, '\n');
  if (!text.startsWith('---\n')) return { data: {}, body: text, bodyLine: 1 };
  const end = text.indexOf('\n---', 4);
  if (end === -1) throw new PageError(file, 1, 'frontmatter is not closed with ---');
  const data: Record<string, string> = {};
  const lines = text.slice(4, end).split('\n');
  lines.forEach((line, i) => {
    if (!line.trim()) return;
    const match = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (!match) throw new PageError(file, i + 2, `frontmatter line is not "key: value": ${line}`);
    data[match[1]] = unquote(match[2].trim());
  });
  const rest = text.slice(end + 4).replace(/^[^\n]*\n/, '');
  return { data, body: rest, bodyLine: lines.length + 3 };
}

function unquote(value: string): string {
  const quoted = /^"(.*)"$/.exec(value) ?? /^'(.*)'$/.exec(value);
  return quoted ? quoted[1].replace(/\\"/g, '"') : value;
}

const ATTR = /([A-Za-z][\w-]*)(?:=(?:"([^"]*)"|'([^']*)'|\{([^}]*)\}))?/g;

export function parseAttrs(source: string, file: string, line: number): Record<string, AttrValue> {
  const attrs: Record<string, AttrValue> = {};
  const rest = source.replace(ATTR, (_all, name: string, dq?: string, sq?: string, expr?: string) => {
    if (dq !== undefined) attrs[name] = dq;
    else if (sq !== undefined) attrs[name] = sq;
    else if (expr !== undefined) attrs[name] = expression(expr.trim(), file, line);
    else attrs[name] = true;
    return '';
  });
  if (rest.trim()) throw new PageError(file, line, `cannot read the attributes: ${rest.trim()}`);
  return attrs;
}

function expression(expr: string, file: string, line: number): AttrValue {
  if (/^-?\d+(\.\d+)?$/.test(expr)) return Number(expr);
  if (expr === 'true' || expr === 'false') return expr === 'true';
  const string = /^"(.*)"$/.exec(expr) ?? /^'(.*)'$/.exec(expr);
  if (string) return string[1];
  throw new PageError(file, line, `only numbers, true/false and strings are allowed in {…}: {${expr}}`);
}

const FENCE = /^\s*(`{3,}|~{3,})/;
const OPEN_START = /^\s*<([A-Z][A-Za-z0-9]*)(?=[\s>/]|$)/;
const CLOSE = /^\s*<\/([A-Z][A-Za-z0-9]*)>\s*$/;

interface Frame {
  node: ComponentNode | null;
  children: Node[];
  text: string[];
}

/** The body as a tree: Markdown runs (dedented) and components with their children */
export function parseBody(body: string, file: string, startLine = 1): Node[] {
  const lines = body.replace(/\r\n?/g, '\n').split('\n');
  const root: Frame = { node: null, children: [], text: [] };
  const stack: Frame[] = [root];
  let fence: string | null = null;

  const top = () => stack[stack.length - 1];
  const flush = (frame: Frame) => {
    const text = dedent(frame.text.join('\n'));
    if (text.trim()) frame.children.push({ type: 'markdown', text });
    frame.text = [];
  };
  const open = (name: string, attrs: Record<string, AttrValue>, line: number): Frame => {
    if (!COMPONENTS.has(name)) throw new PageError(file, line, `unknown component <${name}>`);
    flush(top());
    const node: ComponentNode = { type: 'component', name, attrs, children: [], line };
    top().children.push(node);
    return { node, children: node.children, text: [] };
  };
  const close = (name: string, line: number) => {
    const frame = top();
    if (!frame.node) throw new PageError(file, line, `</${name}> closes nothing`);
    if (frame.node.name !== name) throw new PageError(file, line, `</${name}> closes <${frame.node.name}> (line ${frame.node.line})`);
    flush(frame);
    stack.pop();
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const number = startLine + i;
    const fenceMatch = FENCE.exec(line);
    if (fence) {
      if (fenceMatch && fenceMatch[1][0] === fence[0] && fenceMatch[1].length >= fence.length && !line.trim().slice(fenceMatch[1].length).trim()) fence = null;
      top().text.push(line);
      continue;
    }
    if (fenceMatch) {
      fence = fenceMatch[1];
      top().text.push(line);
      continue;
    }
    const closing = CLOSE.exec(line);
    if (closing) {
      close(closing[1], number);
      continue;
    }
    const opening = OPEN_START.exec(line);
    if (!opening) {
      top().text.push(line);
      continue;
    }
    // the whole opening tag, which may span lines
    let tag = line.slice(opening[0].length);
    let last = i;
    while (!/\/?>/.test(stripQuoted(tag))) {
      last++;
      if (last >= lines.length) throw new PageError(file, number, `<${opening[1]}> is not closed with >`);
      tag += '\n' + lines[last];
    }
    const end = closingBracket(tag);
    const inside = tag.slice(0, end);
    const selfClosing = inside.trimEnd().endsWith('/');
    const attrs = parseAttrs(selfClosing ? inside.trimEnd().slice(0, -1) : inside, file, number);
    const after = tag.slice(end + 1);
    i = last;
    const frame = open(opening[1], attrs, number);
    if (selfClosing) {
      if (after.trim()) throw new PageError(file, number, `text after <${opening[1]} />`);
      continue;
    }
    stack.push(frame);
    const sameLine = new RegExp(`^(.*)</${opening[1]}>\\s*$`).exec(after);
    if (sameLine) {
      frame.text.push(sameLine[1]);
      close(opening[1], number);
    } else if (after.trim()) {
      frame.text.push(after);
    }
  }
  if (fence) throw new PageError(file, startLine + lines.length - 1, 'a code block is not closed');
  if (stack.length > 1) {
    const open = top().node;
    throw new PageError(file, open?.line ?? startLine, `<${open?.name}> is not closed`);
  }
  flush(root);
  return root.children;
}

/** The tag text with quoted values blanked, so a `>` inside a value does not end the tag */
function stripQuoted(tag: string): string {
  return tag.replace(/"[^"]*"|'[^']*'|\{[^}]*\}/g, (m) => ' '.repeat(m.length));
}

function closingBracket(tag: string): number {
  return stripQuoted(tag).indexOf('>');
}

/** Removes the common indentation (blank lines ignored), so a component's indented Markdown is not read as code */
export function dedent(text: string): string {
  const lines = text.split('\n');
  const indents = lines.filter((l) => l.trim()).map((l) => /^[ \t]*/.exec(l)![0].length);
  const cut = indents.length ? Math.min(...indents) : 0;
  return lines
    .map((l) => l.slice(Math.min(cut, /^[ \t]*/.exec(l)![0].length)))
    .join('\n')
    .replace(/^\n+|\n+$/g, '');
}

export function parsePage(source: string, file: string): ParsedPage {
  const { data, body, bodyLine } = parseFrontmatter(source, file);
  return { frontmatter: data, body: parseBody(body, file, bodyLine) };
}
