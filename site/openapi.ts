/**
 * API reference pages from an OpenAPI 3.1 document (EA-262; https://spec.openapis.org/oas/v3.1.0): one page per
 * operation, under api-reference/, with its parameters, request body and responses; a schema is drawn as a field
 * table (its $refs followed, `anyOf` with null read as optional). The document is api-reference/openapi.json, the
 * public operations copied from ec-im-api's snapshot by scripts/sync-openapi.mjs: the reference is never written by
 * hand.
 */
import type { MarkdownIt } from 'markdown-it';
import { escapeHtml, slug } from './render.ts';

type Json = Record<string, unknown>;

export interface Operation {
  method: string;
  path: string;
  /** page path, api-reference/<slug> */
  page: string;
  title: string;
  html: string;
}

const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

function ref(spec: Json, value: unknown, seen: Set<string> = new Set()): Json {
  const node = (value ?? {}) as Json;
  const target = node.$ref;
  if (typeof target !== 'string') return node;
  if (!target.startsWith('#/')) throw new Error(`only local $refs are supported: ${target}`);
  if (seen.has(target)) return { type: 'object', description: `(recursive: ${target.split('/').pop()})` };
  seen.add(target);
  const resolved = target
    .slice(2)
    .split('/')
    .reduce<unknown>((acc, key) => (acc as Json | undefined)?.[key], spec);
  if (resolved === undefined) throw new Error(`unresolved $ref ${target}`);
  return ref(spec, resolved, seen);
}

/** A schema's type in words: string, integer, array of X, one of A | B; null in anyOf makes it optional */
export function typeOf(spec: Json, schema: Json): { type: string; nullable: boolean } {
  const s = ref(spec, schema);
  const variants = (s.anyOf ?? s.oneOf) as Json[] | undefined;
  if (variants) {
    const parts = variants.map((v) => ref(spec, v));
    const nullable = parts.some((p) => p.type === 'null');
    const rest = parts.filter((p) => p.type !== 'null').map((p) => typeOf(spec, p).type);
    return { type: rest.join(' | ') || 'null', nullable };
  }
  if (s.type === 'array') return { type: `array of ${typeOf(spec, (s.items ?? {}) as Json).type}`, nullable: false };
  if (Array.isArray(s.enum)) return { type: s.enum.map((v) => JSON.stringify(v)).join(' | '), nullable: false };
  if (typeof s.type === 'string') return { type: s.format ? `${s.type} (${s.format})` : s.type, nullable: false };
  if (s.properties) return { type: 'object', nullable: false };
  return { type: 'any', nullable: false };
}

interface Row {
  name: string;
  type: string;
  required: boolean;
  description: string;
}

/** An object schema's fields, nested objects as dotted names (two levels) */
export function fields(spec: Json, schema: Json, prefix = '', depth = 0): Row[] {
  const s = ref(spec, schema);
  const props = (s.properties ?? {}) as Record<string, Json>;
  const required = new Set((s.required as string[] | undefined) ?? []);
  const rows: Row[] = [];
  for (const [name, prop] of Object.entries(props)) {
    const { type, nullable } = typeOf(spec, prop);
    const resolved = ref(spec, prop);
    rows.push({ name: prefix + name, type, required: required.has(name) && !nullable, description: String(resolved.description ?? prop.description ?? '') });
    if (resolved.properties && depth < 2) rows.push(...fields(spec, resolved, `${prefix}${name}.`, depth + 1));
  }
  return rows;
}

/** Required fields first (a snapshot sorts keys, so they are spread among the rest), then the others, each in order */
export function requiredFirst(rows: Row[]): Row[] {
  return [...rows.filter((r) => r.required), ...rows.filter((r) => !r.required)];
}

function table(rows: Row[], md: MarkdownIt): string {
  if (!rows.length) return '<p class="muted">No fields.</p>';
  const body = requiredFirst(rows)
    .map(
      (r) =>
        `<tr><td><code>${escapeHtml(r.name)}</code>${r.required ? ' <span class="required">required</span>' : ''}</td>` +
        `<td><code>${escapeHtml(r.type)}</code></td><td>${r.description ? md.renderInline(r.description) : ''}</td></tr>`,
    )
    .join('');
  return `<div class="table-wrap"><table><thead><tr><th>Field</th><th>Type</th><th>Description</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

function dedentDescription(text: string): string {
  const lines = text.split('\n');
  const indents = lines.slice(1).filter((l) => l.trim()).map((l) => /^ */.exec(l)![0].length);
  const cut = indents.length ? Math.min(...indents) : 0;
  return [lines[0], ...lines.slice(1).map((l) => l.slice(Math.min(cut, /^ */.exec(l)![0].length)))].join('\n');
}

export function operations(spec: Json, md: MarkdownIt): Operation[] {
  const paths = (spec.paths ?? {}) as Record<string, Record<string, Json>>;
  const out: Operation[] = [];
  const slugs = new Map<string, number>();
  for (const [path, item] of Object.entries(paths)) {
    for (const method of METHODS) {
      const op = item[method];
      if (!op) continue;
      const title = String(op.summary ?? `${method.toUpperCase()} ${path}`);
      const page = `api-reference/${slug(title, slugs)}`;
      const parts: string[] = [];
      parts.push(`<div class="endpoint"><span class="method method-${method}">${method.toUpperCase()}</span><code>${escapeHtml(path)}</code></div>`);
      if (op.description) parts.push(md.render(dedentDescription(String(op.description))));
      const params = ((op.parameters ?? []) as Json[]).map((p) => ref(spec, p));
      for (const where of ['path', 'query', 'header']) {
        const list = params.filter((p) => p.in === where);
        if (!list.length) continue;
        const rows = list.map((p) => {
          const { type, nullable } = typeOf(spec, (p.schema ?? {}) as Json);
          return { name: String(p.name), type, required: Boolean(p.required) && !nullable, description: String(p.description ?? '') };
        });
        parts.push(`<h2 id="${where}-parameters">${where[0].toUpperCase()}${where.slice(1)} parameters</h2>${table(rows, md)}`);
      }
      const body = ref(spec, op.requestBody);
      const bodySchema = ((body.content as Json | undefined)?.['application/json'] as Json | undefined)?.schema as Json | undefined;
      if (bodySchema) parts.push(`<h2 id="request-body">Request body</h2>${table(fields(spec, bodySchema), md)}`);
      parts.push('<h2 id="responses">Responses</h2>');
      for (const [code, response] of Object.entries((op.responses ?? {}) as Record<string, Json>)) {
        const r = ref(spec, response);
        const schema = ((r.content as Json | undefined)?.['application/json'] as Json | undefined)?.schema as Json | undefined;
        parts.push(
          `<h3 id="response-${code}"><span class="status status-${code[0]}">${escapeHtml(code)}</span> ${escapeHtml(String(r.description ?? ''))}</h3>` +
            (schema ? table(fields(spec, schema), md) : ''),
        );
      }
      out.push({ method, path, page, title, html: parts.join('\n') });
    }
  }
  return out;
}
