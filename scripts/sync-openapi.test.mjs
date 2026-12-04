/** api-reference/openapi.json is what ec-im-api's snapshot gives (EA-262): never edited by hand, never stale. */
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { COPY, extract, PUBLIC, render, SOURCE } from './sync-openapi.mjs'

describe('sync-openapi', () => {
  it.skipIf(!existsSync(SOURCE))('the copy is the public part of ec-im-api\'s snapshot', () => {
    const want = render(JSON.parse(readFileSync(SOURCE, 'utf8')))
    expect(readFileSync(COPY, 'utf8').replace(/\r\n/g, '\n'), 'run node scripts/sync-openapi.mjs').toBe(want)
  })

  it('keeps the public operations and every schema they reach, nothing else', () => {
    const spec = {
      openapi: '3.1.0',
      info: { version: '9' },
      paths: {
        [PUBLIC[0][1]]: { post: { requestBody: { $ref: '#/components/schemas/A' } }, get: { summary: 'not public' } },
        [PUBLIC[1][1]]: { post: { responses: {} } },
        '/api/v1/private': { get: { $ref: '#/components/schemas/Hidden' } },
      },
      components: { schemas: { A: { properties: { b: { $ref: '#/components/schemas/B' } } }, B: { type: 'string' }, Hidden: {} } },
    }
    const out = extract(spec)
    expect(Object.keys(out.paths)).toEqual([PUBLIC[0][1], PUBLIC[1][1]])
    expect(Object.keys(out.paths[PUBLIC[0][1]])).toEqual(['post'])
    expect(Object.keys(out.components.schemas)).toEqual(['A', 'B'])
    expect(out.info).toEqual({ title: 'EasyAlert API', version: '9' })
  })

  it('stops when ec-im-api no longer has a public operation or a schema', () => {
    expect(() => extract({ paths: {} })).toThrow('has no POST')
    const broken = { paths: { [PUBLIC[0][1]]: { post: { $ref: '#/components/schemas/Gone' } }, [PUBLIC[1][1]]: { post: {} } }, components: { schemas: {} } }
    expect(() => extract(broken)).toThrow('unresolved #/components/schemas/Gone')
  })
})
