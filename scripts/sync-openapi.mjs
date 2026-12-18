/**
 * api-reference/openapi.json is the part of ec-im-api's OpenAPI snapshot (../ec-im-api/tests/fixtures/openapi.json)
 * a customer calls: the operations in PUBLIC and the component schemas they reach (EA-262). The reference pages are
 * built from it; nobody edits it by hand. site/openapi.test.ts fails when the copy and ec-im-api's snapshot differ.
 *
 *   node scripts/sync-openapi.mjs            write the copy
 *   node scripts/sync-openapi.mjs --check    exit 1 when the copy is not what ec-im-api's snapshot gives
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
export const SOURCE = join(ROOT, '..', 'ec-im-api', 'tests', 'fixtures', 'openapi.json')
export const COPY = join(ROOT, 'api-reference', 'openapi.json')

/** The operations customers call with their own token or key, never a session; every other operation stays out of the reference */
export const PUBLIC = [
  ['post', '/api/v1/webhooks/ingest/{webhookToken}'],
  ['post', '/api/v1/automation/webhooks/{webhookKey}'],
]

function refsIn(value, found) {
  if (Array.isArray(value)) value.forEach((v) => refsIn(v, found))
  else if (value && typeof value === 'object') {
    for (const [key, v] of Object.entries(value)) {
      if (key === '$ref' && typeof v === 'string') found.add(v)
      else refsIn(v, found)
    }
  }
  return found
}

export function extract(spec) {
  const paths = {}
  for (const [method, path] of PUBLIC) {
    const op = spec.paths?.[path]?.[method]
    if (!op) throw new Error(`ec-im-api's snapshot has no ${method.toUpperCase()} ${path}`)
    paths[path] = { ...(paths[path] ?? {}), [method]: op }
  }
  const schemas = {}
  const queue = [...refsIn(paths, new Set())]
  while (queue.length) {
    const ref = queue.shift()
    const name = ref.replace('#/components/schemas/', '')
    if (schemas[name]) continue
    const schema = spec.components?.schemas?.[name]
    if (!schema) throw new Error(`unresolved ${ref}`)
    schemas[name] = schema
    queue.push(...refsIn(schema, new Set()))
  }
  const sorted = Object.fromEntries(Object.keys(schemas).sort().map((k) => [k, schemas[k]]))
  return { openapi: spec.openapi, info: { title: 'EasyAlert API', version: spec.info?.version ?? '' }, paths, components: { schemas: sorted } }
}

export const render = (spec) => JSON.stringify(extract(spec), null, 1) + '\n'

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (!existsSync(SOURCE)) {
    console.error(`no ${SOURCE}: ec-im-api is checked out next to ec-im-docs`)
    process.exit(2)
  }
  const want = render(JSON.parse(readFileSync(SOURCE, 'utf8')))
  if (process.argv.includes('--check')) {
    const have = existsSync(COPY) ? readFileSync(COPY, 'utf8').replace(/\r\n/g, '\n') : ''
    if (have !== want) {
      console.error('api-reference/openapi.json differs from ec-im-api: node scripts/sync-openapi.mjs')
      process.exit(1)
    }
  } else {
    writeFileSync(COPY, want)
    console.log(`api-reference/openapi.json: ${PUBLIC.length} operations`)
  }
}
