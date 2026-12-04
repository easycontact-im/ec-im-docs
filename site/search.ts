/**
 * Search (EA-262): the build writes search-index.json, one entry per page section (the text under an h2 or h3); the
 * page's script (site/assets/app.js) loads it on the first search and ranks with `rank` below, the same function the
 * unit tests check. No search service: the index ships with the site.
 */

export interface SearchEntry {
  /** page title */
  t: string;
  /** section heading ('' for the page's opening text) */
  h: string;
  /** address with the section's #id */
  u: string;
  /** the section's text */
  x: string;
}

const SECTION = /<h([23]) id="([^"]+)"[^>]*>([\s\S]*?)<\/h\1>/g;

export function textOf(html: string): string {
  return html
    .replace(/<(script|style|svg|button)[\s\S]*?<\/\1>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

const LIMIT = 600;

/** A page's entries: its opening text, then one per h2/h3 section */
export function entriesOf(title: string, url: string, html: string): SearchEntry[] {
  const entries: SearchEntry[] = [];
  const matches = [...html.matchAll(SECTION)];
  const opening = textOf(html.slice(0, matches[0]?.index ?? html.length));
  entries.push({ t: title, h: '', u: url, x: opening.slice(0, LIMIT) });
  matches.forEach((m, i) => {
    const end = matches[i + 1]?.index ?? html.length;
    const text = textOf(html.slice((m.index ?? 0) + m[0].length, end));
    entries.push({ t: title, h: textOf(m[3]), u: `${url}#${m[2]}`, x: text.slice(0, LIMIT) });
  });
  return entries;
}

export function tokens(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 1 || /\d/.test(t));
}

/** Whether a word of `text` starts with `word` ("call" finds "calls", "on" does not find "escalation") */
function has(text: string[], word: string): boolean {
  return text.some((t) => t.startsWith(word));
}

/** Entries holding every word of the query, best first: a word in the heading or title counts more than in the text */
export function rank(entries: SearchEntry[], query: string, limit = 12): SearchEntry[] {
  const words = tokens(query);
  if (!words.length) return [];
  const scored: { e: SearchEntry; s: number }[] = [];
  for (const e of entries) {
    const title = tokens(e.t);
    const heading = tokens(e.h);
    const text = tokens(e.x);
    let score = 0;
    let all = true;
    for (const w of words) {
      const inTitle = has(title, w);
      const inHeading = has(heading, w);
      const inText = has(text, w);
      if (!inTitle && !inHeading && !inText) {
        all = false;
        break;
      }
      score += (inHeading ? 6 : 0) + (inTitle ? 4 : 0) + (inText ? 1 : 0);
    }
    if (all) scored.push({ e, s: e.h ? score : score - 0.5 }); // a section before the page's opening text
  }
  return scored.sort((a, b) => b.s - a.s).slice(0, limit).map((x) => x.e);
}
