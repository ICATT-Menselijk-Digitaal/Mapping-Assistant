import { describe, it, expect } from 'vitest'
import { findIncompleteObjects } from '../requiredFields'
import { createTargetSpec, mergeTargetSpecs } from '../targetSpecs'
import { displayedSchemaOf, parseSpecContent } from '@/utils/schemaSnapshot'

const text = { type: 'string' }

function specOf(title: string) {
  const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` })
  const body = (name: string) => ({
    post: { requestBody: { content: { 'application/json': { schema: ref(name) } } } },
  })
  return {
    openapi: '3.0.0',
    info: { title },
    paths: { '/zaken': body('Zaak'), '/besluiten': body('Besluit') },
    components: {
      schemas: {
        Zaak: {
          type: 'object',
          required: ['url', 'nummer', 'status', 'kenmerk'],
          properties: {
            url: { ...text, readOnly: true },
            nummer: text,
            toelichting: text,
            // Required, with a required field
            status: {
              type: 'object',
              required: ['code'],
              properties: { code: text, uitleg: text },
            },
            // Required, without required fields
            kenmerk: { type: 'object', properties: { bron: text } },
            // Optional, with required fields and a nested optional object
            adres: {
              type: 'object',
              required: ['straat', 'plaats'],
              properties: {
                straat: text,
                plaats: text,
                land: {
                  type: 'object',
                  required: ['code'],
                  properties: { code: text, naam: text },
                },
              },
            },
            // Optional list of objects
            rollen: {
              type: 'array',
              items: { type: 'object', required: ['type'], properties: { type: text, naam: text } },
            },
          },
        },
        Besluit: { type: 'object', required: ['datum'], properties: { datum: text, reden: text } },
      },
    },
  }
}

function targetOf(...titles: string[]) {
  const specs = titles.reduce<ReturnType<typeof createTargetSpec>[]>((loaded, title) => {
    const snapshot = parseSpecContent(JSON.stringify(specOf(title)), 'target')
    const schema = displayedSchemaOf(snapshot, 'target')
    return [...loaded, createTargetSpec(loaded, { ...snapshot, schema })]
  }, [])
  return mergeTargetSpecs(specs)
}

/** The missing paths when only `paths` of the first spec are coupled. */
function missing(...paths: string[]): string[] {
  const mappings = paths.map((path) => ({ targetFieldId: `zaken#/${path}` }))
  return findIncompleteObjects(targetOf('Zaken'), mappings).flatMap((o) =>
    o.missing.map((m) => m.field.path),
  )
}

const COMPLETE = ['Zaak.nummer', 'Zaak.status.code', 'Zaak.kenmerk.bron']

describe('findIncompleteObjects', () => {
  it('reports nothing when nothing is coupled', () => {
    expect(missing()).toEqual([])
  })

  it('reports the required fields of an object once one of its fields is coupled', () => {
    expect(missing('Zaak.toelichting')).toEqual(['Zaak.nummer', 'Zaak.status.code', 'Zaak.kenmerk'])
  })

  it('leaves out other objects, unused optional objects and read-only fields', () => {
    expect(missing(...COMPLETE)).toEqual([])
  })

  it('reports the required fields of an optional object that is partly coupled', () => {
    expect(missing(...COMPLETE, 'Zaak.adres.straat')).toEqual(['Zaak.adres.plaats'])
  })

  it('counts a deeply nested field as use of every object around it', () => {
    expect(missing(...COMPLETE, 'Zaak.adres.land.naam')).toEqual([
      'Zaak.adres.straat',
      'Zaak.adres.plaats',
      'Zaak.adres.land.code',
    ])
    expect(missing('Zaak.adres.land.code')).toContain('Zaak.nummer')
  })

  it('treats the objects in a list the same way', () => {
    expect(missing(...COMPLETE, 'Zaak.rollen.naam')).toEqual(['Zaak.rollen.type'])
  })

  it('marks a required object without required fields as needing any field', () => {
    const [zaak] = findIncompleteObjects(targetOf('Zaken'), [
      { targetFieldId: 'zaken#/Zaak.nummer' },
    ])
    expect(zaak!.missing.map((m) => [m.field.path, m.anyChild])).toEqual([
      ['Zaak.status.code', false],
      ['Zaak.kenmerk', true],
    ])
  })

  it('ignores alternative storage and orphaned couplings', () => {
    const mappings = [{ targetFieldId: null }, { targetFieldId: 'zaken#/Zaak.bestaatNiet' }]
    expect(findIncompleteObjects(targetOf('Zaken'), mappings)).toEqual([])
  })

  it('keeps objects with the same name in different specs apart', () => {
    const result = findIncompleteObjects(targetOf('Zaken', 'Archief'), [
      { targetFieldId: 'archief#/Besluit.reden' },
    ])
    expect(result.map((o) => [o.spec?.name, o.name])).toEqual([['Archief', 'Besluit']])
  })
})
