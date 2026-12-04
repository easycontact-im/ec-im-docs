/**
 * A parsed page (site/mdx.ts) to HTML (EA-262). Markdown through markdown-it 15 (https://github.com/markdown-it/markdown-it,
 * CommonMark + GFM tables, raw HTML off: a page cannot inject markup), code through the given highlighter (shiki in
 * site/build.ts), components to plain HTML that reads without JavaScript (an accordion is <details>, every tab panel is
 * in the page). Headings get ids; h2 and h3 make the page's table of contents; every link is collected for the link
 * check (site/links.ts).
 */
import markdownit, { type MarkdownIt } from 'markdown-it';
import type { AttrValue, ComponentNode, Node } from './mdx.ts';
import { PageError } from './mdx.ts';
import { icon } from './icons.ts';

export interface Heading {
  level: 2 | 3;
  text: string;
  id: string;
}

export interface RenderedPage {
  html: string;
  headings: Heading[];
  links: string[];
}

/** (code, language) → highlighted HTML (a <pre>); language is '' when the fence names none */
export type Highlight = (code: string, lang: string) => string;

interface Env {
  slugs: Map<string, number>;
  headings: Heading[];
  links: string[];
  tabs: number;
}

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** GitHub-style heading ids: lower case, letters/digits/hyphens, a number after a repeat (`setup`, `setup-1`) */
export function slug(text: string, seen: Map<string, number>): string {
  const base =
    text
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/<[^>]*>/g, '')
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .trim()
      .replace(/\s+/g, '-') || 'section';
  const count = seen.get(base) ?? 0;
  seen.set(base, count + 1);
  return count ? `${base}-${count}` : base;
}

/** Inline Markdown to plain text (for heading ids and the table of contents) */
function plain(inline: string): string {
  return inline
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_~]/g, '')
    .trim();
}

export function createMarkdown(highlight: Highlight): MarkdownIt {
  const md = markdownit({ html: false, linkify: false, typographer: false });

  md.core.ruler.push('easyalert_headings_links', (state) => {
    const env = state.env as unknown as Env; // render() passes our Env as markdown-it's env
    state.tokens.forEach((token, i) => {
      if (token.type === 'heading_open') {
        const text = plain(state.tokens[i + 1]?.content ?? '');
        const id = slug(text, env.slugs);
        token.attrSet('id', id);
        const level = Number(token.tag.slice(1));
        if (level === 2 || level === 3) env.headings.push({ level, text, id });
      }
      if (token.type === 'inline') {
        for (const child of token.children ?? []) {
          if (child.type === 'link_open') env.links.push(String(child.attrGet('href') ?? ''));
          if (child.type === 'image') env.links.push(String(child.attrGet('src') ?? ''));
        }
      }
    });
  });

  md.renderer.rules.fence = (tokens, idx) => {
    const token = tokens[idx];
    const [lang = '', ...rest] = token.info.trim().split(/\s+/);
    const title = rest.join(' ');
    return codeBlock(token.content.replace(/\n$/, ''), lang, title, highlight);
  };
  md.renderer.rules.code_block = (tokens, idx) => codeBlock(tokens[idx].content.replace(/\n$/, ''), '', '', highlight);
  md.renderer.rules.table_open = () => '<div class="table-wrap"><table>\n';
  md.renderer.rules.table_close = () => '</table></div>\n';
  const linkOpen = md.renderer.rules.link_open ?? ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));
  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const href = String(tokens[idx].attrGet('href') ?? '');
    if (/^https?:\/\//.test(href)) {
      tokens[idx].attrSet('rel', 'noopener');
      tokens[idx].attrSet('target', '_blank');
    }
    return linkOpen(tokens, idx, options, env, self);
  };
  return md;
}

export function codeBlock(code: string, lang: string, title: string, highlight: Highlight): string {
  const head = title || lang ? `<div class="code-head"><span>${escapeHtml(title || lang)}</span></div>` : '';
  return (
    `<div class="code">${head}` +
    `<button type="button" class="copy" aria-label="Copy code" data-copy>${icon('copy')}<span>Copy</span></button>` +
    `${highlight(code, lang)}</div>\n`
  );
}

const CALLOUTS: Record<string, { icon: string; label: string }> = {
  Note: { icon: 'info', label: 'Note' },
  Info: { icon: 'info', label: 'Info' },
  Tip: { icon: 'lightbulb', label: 'Tip' },
  Warning: { icon: 'triangle-exclamation', label: 'Warning' },
};

export class Renderer {
  private readonly md: MarkdownIt;

  constructor(highlight: Highlight) {
    this.md = createMarkdown(highlight);
  }

  render(nodes: Node[], file: string): RenderedPage {
    const env: Env = { slugs: new Map(), headings: [], links: [], tabs: 0 };
    const html = this.nodes(nodes, env, file);
    return { html, headings: env.headings, links: env.links };
  }

  private nodes(nodes: Node[], env: Env, file: string): string {
    return nodes.map((node) => (node.type === 'markdown' ? this.md.render(node.text, env as unknown as Record<string, unknown>) : this.component(node, env, file))).join('');
  }

  private inline(text: string, env: Env): string {
    return this.md.renderInline(text, env as unknown as Record<string, unknown>);
  }

  private str(node: ComponentNode, name: string, file: string, required = false): string {
    const value: AttrValue | undefined = node.attrs[name];
    if (value === undefined) {
      if (required) throw new PageError(file, node.line, `<${node.name}> needs ${name}="…"`);
      return '';
    }
    return String(value);
  }

  private icon(node: ComponentNode, file: string, className = 'icon'): string {
    const name = this.str(node, 'icon', file);
    if (!name) return '';
    try {
      return icon(name, className);
    } catch (error) {
      throw new PageError(file, node.line, (error as Error).message);
    }
  }

  private only(node: ComponentNode, child: string, file: string): ComponentNode[] {
    const kids = node.children.filter((c) => c.type === 'component' || c.text.trim());
    for (const kid of kids) {
      if (kid.type !== 'component' || kid.name !== child) {
        throw new PageError(file, kid.type === 'component' ? kid.line : node.line, `<${node.name}> holds only <${child}> elements`);
      }
    }
    return kids as ComponentNode[];
  }

  private component(node: ComponentNode, env: Env, file: string): string {
    const body = () => this.nodes(node.children, env, file);
    switch (node.name) {
      case 'Note':
      case 'Info':
      case 'Tip':
      case 'Warning': {
        const kind = CALLOUTS[node.name];
        return (
          `<aside class="callout callout-${node.name.toLowerCase()}" role="note" aria-label="${kind.label}">` +
          `${icon(kind.icon, 'icon callout-icon')}<div class="callout-body">${body()}</div></aside>\n`
        );
      }
      case 'Steps': {
        const steps = this.only(node, 'Step', file);
        return `<ol class="steps">${steps.map((s) => this.component(s, env, file)).join('')}</ol>\n`;
      }
      case 'Step':
        return (
          `<li class="step"><div class="step-title">${this.inline(this.str(node, 'title', file, true), env)}</div>` +
          `<div class="step-body">${body()}</div></li>`
        );
      case 'CardGroup': {
        const cols = Math.min(Math.max(Number(node.attrs.cols ?? 2) || 2, 1), 4);
        const cards = this.only(node, 'Card', file);
        return `<div class="cards cols-${cols}">${cards.map((c) => this.component(c, env, file)).join('')}</div>\n`;
      }
      case 'Card': {
        const href = this.str(node, 'href', file);
        if (href) env.links.push(href);
        const inner =
          `${this.icon(node, file, 'icon card-icon')}<div class="card-title">${this.inline(this.str(node, 'title', file, true), env)}</div>` +
          `<div class="card-body">${body()}</div>`;
        return href ? `<a class="card card-link" href="${escapeHtml(href)}">${inner}</a>` : `<div class="card">${inner}</div>`;
      }
      case 'AccordionGroup': {
        const items = this.only(node, 'Accordion', file);
        return `<div class="accordions">${items.map((a) => this.component(a, env, file)).join('')}</div>\n`;
      }
      case 'Accordion':
        return (
          `<details class="accordion"><summary>${this.icon(node, file)}<span>${this.inline(this.str(node, 'title', file, true), env)}</span></summary>` +
          `<div class="accordion-body">${body()}</div></details>\n`
        );
      case 'Tabs': {
        const tabs = this.only(node, 'Tab', file);
        const group = ++env.tabs;
        const buttons = tabs
          .map((t, i) => {
            const title = this.inline(this.str(t, 'title', file, true), env);
            return `<button type="button" role="tab" id="tab-${group}-${i}" aria-controls="panel-${group}-${i}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${title}</button>`;
          })
          .join('');
        const panels = tabs
          .map(
            (t, i) =>
              `<div role="tabpanel" id="panel-${group}-${i}" aria-labelledby="tab-${group}-${i}" tabindex="0"${i === 0 ? '' : ' hidden'}>` +
              `<div class="tab-title">${escapeHtml(this.str(t, 'title', file, true))}</div>${this.nodes(t.children, env, file)}</div>`,
          )
          .join('');
        return `<div class="tabs" data-tabs><div role="tablist">${buttons}</div>${panels}</div>\n`;
      }
      case 'Tab':
      default:
        throw new PageError(file, node.line, `<${node.name}> is not allowed here`);
    }
  }
}
