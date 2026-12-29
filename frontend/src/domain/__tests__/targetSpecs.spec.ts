import { describe, it, expect } from 'vitest'
import { buildSchema } from '../schema'
import {
  createTargetSpec,
  mergeTargetSpecs,
  qualifyLegacyMappings,
  qualifyLegacyPairs,
  specOfField,
  specSlug,
  splitFieldId,
  targetPathOf,
  type TargetSpec,
} from '../targetSpecs'
import { makeMapping } from '../mappingOps'

const schemaOf = (name: string) =>
  buildSchema(name, [
    {
      id: 'Zaak.adres',
      name: 'adres',
      path: 'Zaak.adres',
      dataType: 'object',
      required: false,
      children: [
        {
          id: 'Zaak.adres.plaats',
          name: 'plaats',
          path: 'Zaak.adres.plaats',
          dataType: 'string',
          required: true,
        },
      ],
    },
  ])

function load(...names: string[]): TargetSpec[] {
  return names.reduce<TargetSpec[]>(
    (specs, name) => [...specs, createTargetSpec(specs, { schema: schemaOf(name), rawSpec: null })],
    [],
  )
}

describe('createTargetSpec', () => {
  it('gives every spec its own id, name and colour, also when titles are equal', () => {
    const specs = load('Zaken API', 'Zaken API', 'Zaken-API')
    expect(specs.map((s) => s.name)).toEqual(['Zaken API', 'Zaken API (2)', 'Zaken-API'])
    expect(specs.map((s) => s.id)).toEqual(['zaken-api', 'zaken-api-2', 'zaken-api-3'])
    expect(new Set(specs.map((s) => s.colorIndex)).size).toBe(3)
  })

  it('reuses the colour of a removed spec without changing the others', () => {
    const [, b, c] = load('A', 'B', 'C')
    const added = createTargetSpec([b!, c!], { schema: schemaOf('D'), rawSpec: null })
    expect([b!.colorIndex, c!.colorIndex, added.colorIndex]).toEqual([1, 2, 0])
  })

  it('names a spec without a title', () => {
    expect(load('')[0]).toMatchObject({ id: 'doelschema', name: 'Doelschema' })
    expect(specSlug('Één & twéé')).toBe('een-twee')
    expect(specSlug('日本')).toBe('doelschema')
  })
})

describe('mergeTargetSpecs', () => {
  const merged = mergeTargetSpecs(load('Zaken API', 'Klanten API'))

  it('keeps fields with the same path in different specs apart', () => {
    expect(merged.all()).toHaveLength(4)
    const field = merged.byId('klanten-api#/Zaak.adres.plaats')
    expect(field).toMatchObject({ path: 'Zaak.adres.plaats', specId: 'klanten-api' })
    expect(merged.parentOf(field!.id)!.id).toBe('klanten-api#/Zaak.adres')
    expect(merged.specs.map((s) => s.name)).toEqual(['Zaken API', 'Klanten API'])
  })

  it('resolves spec and path, also for a field that no longer exists', () => {
    const gone = 'zaken-api#/Zaak.weg'
    expect(specOfField(merged, gone)?.name).toBe('Zaken API')
    expect(targetPathOf(merged, gone)).toBe('Zaak.weg')
    expect(specOfField(merged, 'onbekend#/x')).toBeUndefined()
    expect(specOfField(merged, null)).toBeUndefined()
    expect(splitFieldId('Zaak.weg')).toEqual({ specId: null, path: 'Zaak.weg' })
  })
})

describe('linking data from before several specs', () => {
  it('links couplings and rejected pairs once, and leaves the rest alone', () => {
    const legacy = makeMapping({ sourceFieldId: 'a', targetFieldId: 'Zaak.id' })
    const storage = { ...legacy, targetFieldId: null }
    const linked = qualifyLegacyMappings([legacy, storage], 'zaken-api')
    expect(linked.map((m) => m.targetFieldId)).toEqual(['zaken-api#/Zaak.id', null])
    expect(qualifyLegacyMappings(linked, 'andere')).toBe(linked)

    const pairs = qualifyLegacyPairs(['a::Zaak.id'], 'zaken-api')
    expect(pairs).toEqual(['a::zaken-api#/Zaak.id'])
    expect(qualifyLegacyPairs(pairs, 'andere')).toBe(pairs)
  })
})
