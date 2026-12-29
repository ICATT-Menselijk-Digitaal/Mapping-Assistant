import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { queryClient } from '@/api/queryClient'
import { setVersioned } from '@/api/localBackend'
import { aiStatsResource, loadAll, sourceSchemaResource } from '@/api/resources'
import { parseOpenApiSchema } from '@/utils/openApiParser'
import { useAISuggestions } from '../useAISuggestions'
import { useExport } from '../useExport'
import { useImport } from '../useImport'
import { useMappings } from '../useMappings'
import { useSourceSchema } from '../useSourceSchema'
import { useTargetSpecs } from '../useTargetSpecs'

/** An API whose POST body is `Zaak` with the given properties; `Intern` can't be coupled. */
function spec(title: string, props: string[] = ['id'], method = 'post') {
  const content = { 'application/json': { schema: { $ref: '#/components/schemas/Zaak' } } }
  const properties = Object.fromEntries(props.map((p) => [p, { type: 'string' }]))
  return {
    openapi: '3.0.0',
    info: { title },
    paths: {
      '/zaken': {
        [method]:
          method === 'post' ? { requestBody: { content } } : { responses: { '200': { content } } },
      },
    },
    components: {
      schemas: {
        Zaak: { type: 'object', properties },
        Intern: { type: 'object', properties: { code: { type: 'string' } } },
      },
    },
  }
}
const file = (content: unknown) => new File([JSON.stringify(content)], 'spec.json')
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

beforeEach(() => setActivePinia(createPinia()))
afterEach(() => vi.unstubAllGlobals())

describe('useTargetSpecs', () => {
  it('adds each loaded spec to the merged schema', async () => {
    const target = useTargetSpecs()
    await target.loadFromFile(file(spec('Zaken API')))
    await target.loadFromFile(file(spec('Klanten API', ['id', 'naam'])))

    expect(target.error.value).toBeNull()
    expect(target.displayedSchema.value.all().map((f) => f.id)).toEqual([
      'zaken-api#/Zaak.id',
      'klanten-api#/Zaak.id',
      'klanten-api#/Zaak.naam',
    ])
    expect(useSourceSchema().schema.value.all()).toHaveLength(0)
  })

  it('loads from a URL and keeps both specs when two loads overlap', async () => {
    const respond = (url: string) =>
      Promise.resolve(new Response(JSON.stringify(spec(url.includes('a.json') ? 'A' : 'B'))))
    vi.stubGlobal('fetch', vi.fn<(url: string) => Promise<Response>>(respond))
    const target = useTargetSpecs()
    await Promise.all([
      target.loadFromUrl('https://example.com/a.json'),
      target.loadFromUrl('https://example.com/b.json'),
    ])
    expect(target.specs.value.map((s) => s.name).sort()).toEqual(['A', 'B'])
  })

  it.each([
    ['the same spec is loaded twice', spec('Zaken API'), /al geladen: "Zaken API"/],
    ['the file is not an OpenAPI spec', { foo: 1 }, /OpenAPI/],
  ])('shows an error and keeps the loaded specs when %s', async (_case, content, message) => {
    const target = useTargetSpecs()
    await target.loadFromFile(file(spec('Zaken API')))
    await target.loadFromFile(file(content))
    expect(target.error.value).toMatch(message)
    expect(target.specs.value).toHaveLength(1)
  })

  it('keeps a spec without POST operations, but offers no fields for it', async () => {
    const target = useTargetSpecs()
    await target.loadFromFile(file(spec('Alleen lezen', ['id'], 'get')))
    expect(target.displayedSchema.value.specs).toHaveLength(1)
    expect(target.displayedSchema.value.all()).toHaveLength(0)
  })

  it('removes a spec with its couplings and suggestions, and nothing else', async () => {
    const target = useTargetSpecs()
    const mappings = useMappings()
    const ai = useAISuggestions()
    await target.loadFromFile(file(spec('Zaken API')))
    await target.loadFromFile(file(spec('Klanten API')))
    const removed = mappings.createMapping({
      sourceFieldId: 'a',
      targetFieldId: 'zaken-api#/Zaak.id',
    })
    mappings.createMapping({ sourceFieldId: 'a', targetFieldId: 'klanten-api#/Zaak.id' })
    mappings.createAlternativeStorageCoupling({ sourceFieldId: 'pdf' })
    mappings.selectMapping(removed!.id)
    ai.suggestions = ['zaken-api', 'klanten-api'].map((id) => ({
      id,
      sourceFieldId: 'b',
      targetFieldId: `${id}#/Zaak.id`,
      confidenceScore: 0.9,
      status: 'pending',
    }))
    ai.traceSuggestion('zaken-api')

    target.removeSpec('zaken-api')

    expect(target.specs.value.map((s) => s.id)).toEqual(['klanten-api'])
    expect(mappings.mappings.map((m) => m.targetFieldId)).toEqual(['klanten-api#/Zaak.id', null])
    expect(mappings.selectedMappingId).toBeNull()
    expect(ai.suggestions.map((s) => s.id)).toEqual(['klanten-api'])
    expect(ai.tracedSuggestionId).toBeNull()
  })

  it('restores all specs after a reload', async () => {
    const target = useTargetSpecs()
    await target.loadFromFile(file(spec('Zaken API')))
    await target.loadFromFile(file(spec('Klanten API')))
    const before = target.specs.value.map(({ id, name, colorIndex, rawSpec }) => ({
      id,
      name,
      colorIndex,
      rawSpec,
    }))
    await settle()
    queryClient.clear()
    expect(target.specs.value).toHaveLength(0)
    await loadAll()
    expect(target.specs.value).toMatchObject(before)
    expect(target.displayedSchema.value.all()).toHaveLength(2)
  })

  it('reads a workspace saved with a single target schema, with its couplings', async () => {
    const rawSpec = spec('Zaken API')
    await setVersioned('targetSchema', {
      name: 'Zaken API',
      fields: parseOpenApiSchema(rawSpec).all(),
      rawSpec,
    })
    await setVersioned('mappings', [
      { id: 'm', sourceFieldId: 'a', targetFieldId: 'Zaak.id', transformations: [] },
    ])
    await setVersioned('aiStats', {
      totalGenerated: 1,
      accepted: 0,
      rejected: 1,
      rejectedPairs: ['b::Zaak.id'],
    })
    // Twice: the second load reads what the first one saved.
    for (let i = 0; i < 2; i++) {
      await loadAll()
      await settle()
      expect(useTargetSpecs().displayedSchema.value.has('zaken-api#/Zaak.id')).toBe(true)
      expect(useMappings().mappings[0]!.targetFieldId).toBe('zaken-api#/Zaak.id')
      expect(aiStatsResource.current().rejectedPairs).toEqual(['b::zaken-api#/Zaak.id'])
      queryClient.clear()
    }
  })

  it('reads a saved workspace without a target schema as no specs', async () => {
    await setVersioned('targetSchema', { name: '', fields: [], rawSpec: null })
    await loadAll()
    expect(useTargetSpecs().specs.value).toEqual([])
  })
})

describe('removing the source schema', () => {
  it('removes its couplings and suggestions, and makes room for another', async () => {
    const source = useSourceSchema()
    const target = useTargetSpecs()
    const mappings = useMappings()
    const ai = useAISuggestions()
    await source.loadFromFile(file(spec('Bron', ['id', 'naam'], 'get')))
    await target.loadFromFile(file(spec('Zaken API', ['id', 'naam'])))
    expect(source.displayedSchema.value.specs).toMatchObject([{ id: 'bron', name: 'Bron' }])
    const created = mappings.createMapping({
      sourceFieldId: 'Zaak.id',
      targetFieldId: 'zaken-api#/Zaak.id',
    })
    mappings.createAlternativeStorageCoupling({ sourceFieldId: 'Zaak.naam' })
    mappings.createDefaultValueCoupling({ targetFieldId: 'zaken-api#/Zaak.naam' })
    mappings.selectMapping(created!.id)
    ai.suggestions = [
      {
        id: 's',
        sourceFieldId: 'Zaak.naam',
        targetFieldId: 'zaken-api#/Zaak.naam',
        confidenceScore: 0.9,
        status: 'pending',
      },
    ]

    source.remove()

    expect(source.displayedSchema.value.specs).toEqual([])
    expect(source.rawSpec.value).toBeNull()
    expect(mappings.mappings).toMatchObject([
      { sourceFieldId: null, targetFieldId: 'zaken-api#/Zaak.naam' },
    ])
    expect(mappings.selectedMappingId).toBeNull()
    expect(ai.suggestions).toEqual([])
    expect(target.specs.value).toHaveLength(1)

    await settle()
    queryClient.clear()
    await loadAll()
    expect(source.displayedSchema.value.specs).toEqual([])

    await source.loadFromFile(file(spec('Andere bron', ['id'], 'get')))
    expect(source.displayedSchema.value.specs.map((s) => s.name)).toEqual(['Andere bron'])
  })
})

describe('export and import with several target specs', () => {
  async function exportTwoApis() {
    const source = useSourceSchema()
    const target = useTargetSpecs()
    await source.loadFromFile(file(spec('Bron', ['id', 'naam'], 'get')))
    await target.loadFromFile(file(spec('Zaken API')))
    await target.loadFromFile(file(spec('Klanten API')))
    const mappings = useMappings()
    mappings.createMapping({ sourceFieldId: 'Zaak.id', targetFieldId: 'zaken-api#/Zaak.id' })
    mappings.createMapping({ sourceFieldId: 'Zaak.naam', targetFieldId: 'klanten-api#/Zaak.id' })
    return useExport().exportMappingSet(
      { schema: source.displayedSchema.value, rawSpec: source.rawSpec.value },
      { schema: target.displayedSchema.value, specs: target.specs.value },
    )
  }

  it('says for every coupling which schema it is for, and restores exactly that', async () => {
    const exported = await exportTwoApis()
    expect(exported.targetSchemas).toEqual([
      { id: 'zaken-api', name: 'Zaken API', openApiSpec: spec('Zaken API') },
      { id: 'klanten-api', name: 'Klanten API', openApiSpec: spec('Klanten API') },
    ])
    expect(exported.fieldMappings).toMatchObject([
      { sourceField: 'Zaak.id', targetSchemaId: 'zaken-api', targetField: 'Zaak.id' },
      { sourceField: 'Zaak.naam', targetSchemaId: 'klanten-api', targetField: 'Zaak.id' },
    ])

    queryClient.clear()
    sourceSchemaResource.write(sourceSchemaResource.current())
    const target = useTargetSpecs()
    const importer = useImport()
    await importer.importMappingSet(file(exported), useSourceSchema(), target)

    expect(importer.error.value).toBeNull()
    expect(target.displayedSchema.value.specs.map((s) => s.name)).toEqual([
      'Zaken API',
      'Klanten API',
    ])
    expect(useMappings().mappings).toMatchObject([
      { sourceFieldId: 'Zaak.id', targetFieldId: 'zaken-api#/Zaak.id' },
      { sourceFieldId: 'Zaak.naam', targetFieldId: 'klanten-api#/Zaak.id' },
    ])
    expect(useMappings().mappings.some((m) => m.orphaned)).toBe(false)
  })

  it('marks a coupling to a schema that is not in the file as orphaned', async () => {
    const exported = await exportTwoApis()
    exported.fieldMappings[1]!.targetSchemaId = 'weg'
    await useImport().importMappingSet(file(exported), useSourceSchema(), useTargetSpecs())
    expect(useMappings().mappings.map((m) => m.orphaned)).toEqual([undefined, true])
  })

  it.each([
    ['no target schemas', { targetSchemas: [] }, /doelschema/],
    ['a schema without id', { targetSchemas: [{ name: 'X', fields: [] }] }, /doelschema 1/],
    [
      'a duplicate schema id',
      { targetSchemas: ['A', 'B'].map((name) => ({ id: 'x', name, fields: [] })) },
      /meer dan één keer/,
    ],
    [
      'a coupling without a schema',
      { fieldMappings: [{ sourceField: 'a', targetField: 'b', transformations: [] }] },
      /koppeling 1 noemt geen doelschema/,
    ],
  ])('rejects a file with %s and changes nothing', async (_case, broken, message) => {
    const exported = await exportTwoApis()
    const before = [useMappings().mappings, useTargetSpecs().specs.value]
    const importer = useImport()
    await importer.importMappingSet(
      file({ ...exported, ...broken }),
      useSourceSchema(),
      useTargetSpecs(),
    )
    expect(importer.error.value).toMatch(message)
    expect([useMappings().mappings, useTargetSpecs().specs.value]).toEqual(before)
  })
})
