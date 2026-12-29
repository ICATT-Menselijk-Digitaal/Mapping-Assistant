import { describe, expect, it } from 'vitest'
import type { MappingSide } from '@/domain/coupling'
import { displayedSchemaOf, parseSpecContent, snapshotFromExport } from '../schemaSnapshot'

const zaakRef = { $ref: '#/components/schemas/Zaak' }
const inline = { type: 'object', required: ['naam'], properties: { naam: { type: 'string' } } }
const json = (schema: unknown) => ({ content: { 'application/json': { schema } } })

function makeSpec(operations: object, components: object = {}) {
  return {
    openapi: '3.0.0',
    info: { title: 'Test' },
    paths: { '/v1.0/zaken': operations },
    components: {
      schemas: {
        Zaak: { type: 'object', properties: { id: { type: 'string' } } },
        Zaken: { type: 'array', items: zaakRef },
        Status: { type: 'object', properties: { code: { type: 'string' } } },
      },
      ...components,
    },
  }
}
const withResponse = (schema: unknown) => makeSpec({ get: { responses: { 200: json(schema) } } })

function fieldIds(spec: unknown, side: MappingSide = 'source'): string[] {
  const snapshot = parseSpecContent(JSON.stringify(spec), side)
  return displayedSchemaOf(snapshot, side)
    .all()
    .map((f) => f.id)
}

describe('fields shown for a spec', () => {
  it.each([
    ['a list', { type: 'array', items: zaakRef }],
    ['a reference to a list', { $ref: '#/components/schemas/Zaken' }],
    ['a described reference', { description: 'De zaak', allOf: [zaakRef] }],
  ])('finds the schema behind %s', (_, schema) => {
    expect(fieldIds(withResponse(schema))).toEqual(['Zaak.id'])
  })

  it('shows every option of a choice', () => {
    const spec = withResponse({ oneOf: [zaakRef, { $ref: '#/components/schemas/Status' }] })
    expect(fieldIds(spec)).toEqual(['Zaak.id', 'Status.code'])
  })

  // The dots of the URL would otherwise be read as levels in the field path.
  it('names inline fields after their operation, without the dots of the URL', () => {
    const name = 'GET /v1_0/zaken (200)'
    expect(fieldIds(withResponse(inline))).toEqual([`${name}.naam`])
    expect(fieldIds(withResponse({ type: 'array', items: inline }))).toEqual([`${name}.naam`])
    const spec = makeSpec({ post: { requestBody: json(inline) } })
    expect(fieldIds(spec, 'target')).toEqual(['POST /v1_0/zaken.naam'])
  })

  it('leaves out the search parameters of a _zoek endpoint', () => {
    const spec = makeSpec({ post: { requestBody: json(zaakRef) } })
    Object.assign(spec.paths, { '/zaken/_zoek': { post: { requestBody: json(inline) } } })
    expect(fieldIds(spec, 'target')).toEqual(['Zaak.id'])
  })

  it('follows references to shared responses and request bodies', () => {
    const spec = makeSpec(
      {
        get: { responses: { 200: { $ref: '#/components/responses/ZaakResponse' } } },
        post: { requestBody: { $ref: '#/components/requestBodies/ZaakBody' } },
      },
      { responses: { ZaakResponse: json(zaakRef) }, requestBodies: { ZaakBody: json(zaakRef) } },
    )
    expect(fieldIds(spec, 'source')).toEqual(['Zaak.id'])
    expect(fieldIds(spec, 'target')).toEqual(['Zaak.id'])
  })

  it('reads request and response bodies of Swagger 2', () => {
    const schema = { $ref: '#/definitions/Zaak' }
    const spec = {
      swagger: '2.0',
      paths: {
        '/zaken': {
          get: { responses: { 200: { schema: { type: 'array', items: schema } } } },
          post: { parameters: [{ in: 'query' }, { in: 'body', schema }] },
        },
      },
      definitions: { Zaak: { type: 'object', properties: { id: { type: 'string' } } } },
    }
    expect(fieldIds(spec, 'source')).toEqual(['id'])
    expect(fieldIds(spec, 'target')).toEqual(['id'])
  })

  it('does not hang on lists that refer to themselves', () => {
    const spec = withResponse({ $ref: '#/components/schemas/Loop' })
    Object.assign(spec.components.schemas, {
      Loop: { type: 'array', items: { $ref: '#/components/schemas/Loop' } },
    })
    expect(fieldIds(spec)).toEqual([])
  })
})

describe('a malformed spec', () => {
  // The second one only fails in the part that is shown, not in the full parse.
  it.each([
    ['a schema without content', { Zaak: null }],
    ['an empty allOf branch', { Zaak: { allOf: [null] } }],
  ])('is refused on loading and on importing: %s', (_, schemas) => {
    const spec = { ...withResponse(zaakRef), components: { schemas } }
    expect(() => parseSpecContent(JSON.stringify(spec), 'source')).toThrow(
      'Ongeldig bestand: de OpenAPI-spec bevat een onjuist opgebouwd schema',
    )
    expect(() =>
      snapshotFromExport({ name: 'Test', openApiSpec: spec }, 'bronschema', undefined),
    ).toThrow('de OpenAPI-specificatie van het bronschema "Test" is ongeldig.')
  })
})
