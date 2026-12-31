import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { exportMetaResource } from '@/api/resources'
import { useExport } from '../useExport'
import { useImport } from '../useImport'
import { useMappings } from '../useMappings'
import { useAISuggestions } from '../useAISuggestions'
import { useSourceSchema } from '../useSourceSchema'
import { useTargetSpecs } from '../useTargetSpecs'
import { ALTERNATIVE_STORAGE_REQUIRED_ANALYSIS, isResolved } from '@/domain/coupling'
import { usedAlternativeStorageNames } from '@/domain/mappingOps'

// The format from before several target specs: one `targetSchema`, no ids.
const exportPayload = {
  metadata: { exportVersion: 7, exportedAt: '2026-06-04T00:00:00.000Z' },
  sourceSchema: {
    name: 'Source',
    fields: [
      {
        id: 'customerId',
        name: 'customerId',
        path: 'customerId',
        dataType: 'string',
        required: true,
      },
      { id: 'address', name: 'address', path: 'address', dataType: 'object', required: false },
      {
        id: 'address.city',
        name: 'city',
        path: 'address.city',
        dataType: 'string',
        required: false,
      },
    ],
  },
  targetSchema: {
    name: 'Target',
    fields: [
      { id: 'id', name: 'id', path: 'id', dataType: 'string', required: true },
      { id: 'city', name: 'city', path: 'city', dataType: 'string', required: false },
    ],
  },
  fieldMappings: [
    {
      sourceField: 'customerId',
      targetField: 'id',
      transformations: [
        { expression: 'substring(0, 10)', label: 'Truncate', source: 'mismatch-solution' },
      ],
    },
    { sourceField: 'address.city', targetField: 'city', transformations: [] },
  ],
  statistics: { ai: { totalGenerated: 0, accepted: 0, rejected: 0, rejectedPairs: [] } },
}

function jsonFile(payload: unknown): File {
  return new File([JSON.stringify(payload)], 'export.json', { type: 'application/json' })
}

beforeEach(() => {
  setActivePinia(createPinia())
})

describe('useImport', () => {
  it('restores source schema, target schema, and field mappings from a valid file', async () => {
    const src = useSourceSchema()
    const tgt = useTargetSpecs()
    const mappings = useMappings()
    const importer = useImport()

    await importer.importMappingSet(jsonFile(exportPayload), src, tgt)

    expect(src.schema.value.name).toBe('Source')
    expect(src.schema.value.all().map((f) => f.id)).toEqual([
      'customerId',
      'address',
      'address.city',
    ])
    expect(tgt.displayedSchema.value.name).toBe('Target')
    expect(tgt.displayedSchema.value.all().map((f) => f.id)).toEqual(['target#/id', 'target#/city'])

    expect(mappings.mappings).toHaveLength(2)
    expect(mappings.mappings[0]).toMatchObject({
      sourceFieldId: 'customerId',
      targetFieldId: 'target#/id',
      status: 'confirmed',
    })
    expect(mappings.mappings[0]!.transformations).toHaveLength(1)
    expect(mappings.mappings[0]!.transformations[0]).toMatchObject({
      expression: 'substring(0, 10)',
      label: 'Truncate',
      source: 'mismatch-solution',
    })
    expect(mappings.mappings[0]!.transformations[0]!.id).toBeTruthy()
    expect(mappings.mappings[1]!.sourceFieldId).toBe('address.city')
  })

  it('emits a MappingSetImported event with the restored payload', async () => {
    const src = useSourceSchema()
    const tgt = useTargetSpecs()
    const importer = useImport()

    await importer.importMappingSet(jsonFile(exportPayload), src, tgt)

    expect(importer.lastEvent.value).not.toBeNull()
    expect(importer.lastEvent.value?.type).toBe('MappingSetImported')
    expect(importer.lastEvent.value?.timestamp).toBeTruthy()
    expect(importer.lastEvent.value?.payload.metadata.exportVersion).toBe(7)
  })

  it('preserves resolvesMismatch on transformation rules so the mismatch stays resolved', async () => {
    const src = useSourceSchema()
    const tgt = useTargetSpecs()
    const mappings = useMappings()
    const importer = useImport()

    const payload = {
      ...exportPayload,
      fieldMappings: [
        {
          sourceField: 'customerId',
          targetField: 'id',
          transformations: [
            {
              expression: 'substring(0, 10)',
              label: 'Truncate',
              source: 'mismatch-solution',
              resolvesMismatch: 'truncate',
            },
          ],
        },
      ],
    }
    await importer.importMappingSet(jsonFile(payload), src, tgt)

    expect(mappings.mappings[0]!.transformations[0]!.resolvesMismatch).toBe('truncate')
  })

  // Scenario: Importing a koppelingsset restores alternative-storage couplings and their names
  it('restores an alternative-storage coupling as resolved, with its name suggested again', async () => {
    const src = useSourceSchema()
    const tgt = useTargetSpecs()
    const mappings = useMappings()
    const importer = useImport()

    const payload = {
      ...exportPayload,
      fieldMappings: [
        {
          sourceField: 'address.city',
          targetField: null,
          alternativeStorage: 'PDF',
          transformations: [],
        },
      ],
    }
    await importer.importMappingSet(jsonFile(payload), src, tgt)

    const restored = mappings.mappings[0]!
    expect(restored.targetFieldId).toBeNull()
    expect(restored.orphaned).toBeUndefined()
    expect(isResolved(ALTERNATIVE_STORAGE_REQUIRED_ANALYSIS, restored)).toBe(true)
    expect(usedAlternativeStorageNames(mappings.mappings)).toEqual(['PDF'])
  })

  it('restores schemas only when fieldMappings is empty', async () => {
    const src = useSourceSchema()
    const tgt = useTargetSpecs()
    const mappings = useMappings()
    const importer = useImport()

    const empty = { ...exportPayload, fieldMappings: [] }
    await importer.importMappingSet(jsonFile(empty), src, tgt)

    expect(src.schema.value.all()).toHaveLength(3)
    expect(tgt.displayedSchema.value.all()).toHaveLength(2)
    expect(mappings.mappings).toHaveLength(0)
  })

  it('restores AI statistics from the export payload', async () => {
    const src = useSourceSchema()
    const tgt = useTargetSpecs()
    const ai = useAISuggestions()
    const importer = useImport()

    const payload = {
      ...exportPayload,
      statistics: {
        ai: { totalGenerated: 7, accepted: 3, rejected: 2, rejectedPairs: ['a::b', 'c::d'] },
      },
    }
    await importer.importMappingSet(jsonFile(payload), src, tgt)

    expect(ai.totalGenerated).toBe(7)
    expect(ai.accepted).toBe(3)
    expect(ai.rejected).toBe(2)
    expect([...ai.rejectedPairs]).toEqual(['a::target#/b', 'c::target#/d'])
  })

  describe('export version', () => {
    const exportAgain = () => {
      const src = useSourceSchema()
      const tgt = useTargetSpecs()
      return useExport().exportMappingSet(
        { schema: src.schema.value, rawSpec: null },
        { schema: tgt.displayedSchema.value, specs: tgt.specs.value },
      )
    }

    // Scenario: Re-importing an exported file preserves its export version
    it('continues the count from the imported export version', async () => {
      await useImport().importMappingSet(
        jsonFile(exportPayload),
        useSourceSchema(),
        useTargetSpecs(),
      )

      expect(exportMetaResource.current()).toEqual({
        exportVersion: 7,
        exportedAt: '2026-06-04T00:00:00.000Z',
      })
      expect(exportAgain().metadata.exportVersion).toBe(8)
    })

    it('replaces a higher local count with the imported one', async () => {
      exportMetaResource.write({ exportVersion: 12, exportedAt: '2026-10-01T00:00:00.000Z' })

      await useImport().importMappingSet(
        jsonFile(exportPayload),
        useSourceSchema(),
        useTargetSpecs(),
      )

      expect(exportAgain().metadata.exportVersion).toBe(8)
    })

    // Scenario: Importing an older export without an export version starts the count again
    it('restarts the count at 1 after importing an older export', async () => {
      exportMetaResource.write({ exportVersion: 4, exportedAt: '2026-10-01T00:00:00.000Z' })
      const { metadata: _m, ...rest } = exportPayload
      const legacy = { version: '1.1', exportedAt: '2026-06-04T00:00:00.000Z', ...rest }

      const importer = useImport()
      await importer.importMappingSet(jsonFile(legacy), useSourceSchema(), useTargetSpecs())

      expect(importer.error.value).toBeNull()
      expect(exportAgain().metadata.exportVersion).toBe(1)
    })

    // Scenario: Importing a file with an unreadable export version
    it('imports with a warning and restarts the count at 1 when the export version is unreadable', async () => {
      exportMetaResource.write({ exportVersion: 4, exportedAt: '2026-10-01T00:00:00.000Z' })
      const unreadable = { ...exportPayload, metadata: { exportVersion: 'drie' } }

      const importer = useImport()
      await importer.importMappingSet(jsonFile(unreadable), useSourceSchema(), useTargetSpecs())

      expect(importer.error.value).toBeNull()
      expect(importer.warnings.value.some((w) => /exportversie/i.test(w))).toBe(true)
      expect(exportAgain().metadata.exportVersion).toBe(1)
    })

    it('leaves the count untouched when the import fails', async () => {
      exportMetaResource.write({ exportVersion: 4, exportedAt: '2026-10-01T00:00:00.000Z' })

      await useImport().importMappingSet(
        new File(['{not-json'], 'broken.json', { type: 'application/json' }),
        useSourceSchema(),
        useTargetSpecs(),
      )

      expect(exportMetaResource.current().exportVersion).toBe(4)
    })
  })

  it('replaces existing state on import (does not merge)', async () => {
    const src = useSourceSchema()
    const tgt = useTargetSpecs()
    const mappings = useMappings()
    mappings.createMapping({ sourceFieldId: 'existing-src', targetFieldId: 'existing-tgt' })

    const importer = useImport()
    await importer.importMappingSet(jsonFile(exportPayload), src, tgt)

    expect(mappings.mappings).toHaveLength(2)
    expect(mappings.mappings.find((m) => m.sourceFieldId === 'existing-src')).toBeUndefined()
  })

  describe('OpenAPI specs in the file', () => {
    // Zaak gets its fields through allOf, so they only exist on the displayed schema.
    const spec = (title: string, method: 'get' | 'post') => {
      const content = {
        'application/json': { schema: { $ref: '#/components/schemas/Zaak' } },
      }
      return {
        openapi: '3.0.0',
        info: { title },
        servers: [{ url: 'https://example.com/api' }],
        paths: {
          '/zaken': {
            [method]:
              method === 'get'
                ? { responses: { '200': { content } } }
                : { requestBody: { content } },
          },
        },
        components: {
          schemas: {
            Basis: { type: 'object', properties: { id: { type: 'string' } } },
            Zaak: { allOf: [{ $ref: '#/components/schemas/Basis' }] },
          },
        },
      }
    }
    const withSpecs = {
      ...exportPayload,
      sourceSchema: { name: 'Bron', openApiSpec: spec('Bron', 'get') },
      targetSchema: { name: 'Doel', openApiSpec: spec('Doel', 'post') },
      fieldMappings: [{ sourceField: 'Zaak.id', targetField: 'Zaak.id', transformations: [] }],
    }
    const fetchSpy = vi.fn<typeof fetch>(() => Promise.reject(new Error('offline')))

    beforeEach(() => vi.stubGlobal('fetch', fetchSpy))
    afterEach(() => {
      fetchSpy.mockClear()
      vi.unstubAllGlobals()
    })

    it('restores the full specs without the network and exports the same specs again', async () => {
      const src = useSourceSchema()
      const tgt = useTargetSpecs()
      const importer = useImport()
      await importer.importMappingSet(jsonFile(withSpecs), src, tgt)

      expect(importer.error.value).toBeNull()
      expect(src.displayedSchema.value.has('Zaak.id')).toBe(true)
      expect(useMappings().mappings[0]!.orphaned).toBeUndefined()

      const again = useExport().exportMappingSet(
        { schema: src.displayedSchema.value, rawSpec: src.rawSpec.value },
        { schema: tgt.displayedSchema.value, specs: tgt.specs.value },
      )
      expect(again.sourceSchema).toEqual(withSpecs.sourceSchema)
      expect(again.targetSchemas).toEqual([{ id: 'doel', ...withSpecs.targetSchema }])
      expect(again.fieldMappings).toEqual([
        { ...withSpecs.fieldMappings[0], targetSchemaId: 'doel' },
      ])
      expect(fetchSpy).not.toHaveBeenCalled()
    })

    const urlOnly = {
      ...withSpecs,
      sourceSchema: { name: 'Bron', sourceUrl: 'https://example.com/bron.json' },
      targetSchema: { name: 'Doel', sourceUrl: 'https://example.com/doel.json' },
    }

    it('asks to load the schema first for an older export that only has a URL', async () => {
      const importer = useImport()
      const result = await importer.importMappingSet(
        jsonFile(urlOnly),
        useSourceSchema(),
        useTargetSpecs(),
      )

      expect(result).toBeNull()
      expect(importer.error.value).toContain('Laad eerst het bronschema "Bron"')
      expect(fetchSpy).not.toHaveBeenCalled()
    })

    it('imports an older URL-only export onto the matching loaded schemas', async () => {
      const src = useSourceSchema()
      const tgt = useTargetSpecs()
      await src.loadFromFile(jsonFile(spec('Bron', 'get')))
      await tgt.loadFromFile(jsonFile(spec('Doel', 'post')))

      const importer = useImport()
      await importer.importMappingSet(jsonFile(urlOnly), src, tgt)

      expect(importer.error.value).toBeNull()
      expect(useMappings().mappings).toHaveLength(1)
      expect(useMappings().mappings[0]!.orphaned).toBeUndefined()
    })
  })

  it.each([
    ['a coupling is malformed', { fieldMappings: [{ sourceField: 'a', targetField: 'b' }] }],
    ['the target spec is invalid', { targetSchema: { name: 'T', openApiSpec: { foo: 1 } } }],
    ['schema fields are malformed', { sourceSchema: { name: 'S', fields: [{ id: 1 }] } }],
  ])('leaves the whole workspace untouched when %s', async (_case, broken) => {
    const src = useSourceSchema()
    const tgt = useTargetSpecs()
    const mappings = useMappings()
    await useImport().importMappingSet(jsonFile(exportPayload), src, tgt)
    const before = [src.schema.value, tgt.displayedSchema.value, mappings.mappings]

    const importer = useImport()
    const result = await importer.importMappingSet(
      jsonFile({ ...exportPayload, ...broken }),
      src,
      tgt,
    )

    expect(result).toBeNull()
    expect(importer.error.value).toMatch(/^Ongeldig importbestand/)
    expect([src.schema.value, tgt.displayedSchema.value, mappings.mappings]).toEqual(before)
  })

  it('imports a file without statistics', async () => {
    const { statistics: _s, ...rest } = exportPayload
    const importer = useImport()
    await importer.importMappingSet(jsonFile(rest), useSourceSchema(), useTargetSpecs())

    expect(importer.error.value).toBeNull()
    expect(useAISuggestions().totalGenerated).toBe(0)
  })

  describe('error handling', () => {
    function invalidJsonFile(): File {
      return new File(['{not-json'], 'broken.json', { type: 'application/json' })
    }
    function invalidShapeFile(): File {
      return new File([JSON.stringify({ version: '1.1' })], 'bad.json', {
        type: 'application/json',
      })
    }

    it('sets error and returns null when the file is not valid JSON', async () => {
      const src = useSourceSchema()
      const tgt = useTargetSpecs()
      const importer = useImport()

      const result = await importer.importMappingSet(invalidJsonFile(), src, tgt)

      expect(result).toBeNull()
      expect(importer.error.value).toBeTruthy()
      expect(importer.error.value).toMatch(/json|format|ongeldig/i)
    })

    it('sets error and returns null when the payload shape is invalid', async () => {
      const src = useSourceSchema()
      const tgt = useTargetSpecs()
      const importer = useImport()

      const result = await importer.importMappingSet(invalidShapeFile(), src, tgt)

      expect(result).toBeNull()
      expect(importer.error.value).toBeTruthy()
    })

    it('preserves existing app state when import fails on invalid format', async () => {
      const src = useSourceSchema()
      const tgt = useTargetSpecs()
      const mappings = useMappings()
      const ai = useAISuggestions()

      await useImport().importMappingSet(jsonFile(exportPayload), src, tgt)
      const sourceFieldsBefore = src.schema.value.all().map((f) => f.id)
      const targetFieldsBefore = tgt.displayedSchema.value.all().map((f) => f.id)
      const mappingsBefore = mappings.mappings.map((m) => ({ ...m }))
      const aiTotalBefore = ai.totalGenerated

      const importer = useImport()
      const result = await importer.importMappingSet(invalidShapeFile(), src, tgt)

      expect(result).toBeNull()
      expect(src.schema.value.all().map((f) => f.id)).toEqual(sourceFieldsBefore)
      expect(tgt.displayedSchema.value.all().map((f) => f.id)).toEqual(targetFieldsBefore)
      expect(mappings.mappings).toEqual(mappingsBefore)
      expect(ai.totalGenerated).toBe(aiTotalBefore)
    })

    it('clears the previous error on a successful import', async () => {
      const src = useSourceSchema()
      const tgt = useTargetSpecs()
      const importer = useImport()

      await importer.importMappingSet(invalidShapeFile(), src, tgt)
      expect(importer.error.value).toBeTruthy()

      await importer.importMappingSet(jsonFile(exportPayload), src, tgt)
      expect(importer.error.value).toBeNull()
    })

    it('clearError() resets the error ref', async () => {
      const src = useSourceSchema()
      const tgt = useTargetSpecs()
      const importer = useImport()

      await importer.importMappingSet(invalidShapeFile(), src, tgt)
      expect(importer.error.value).toBeTruthy()

      importer.clearError()
      expect(importer.error.value).toBeNull()
    })

    it('clearWarnings() resets the warnings ref', async () => {
      const src = useSourceSchema()
      const tgt = useTargetSpecs()
      const importer = useImport()

      const payload = { ...exportPayload, metadata: { exportVersion: 'drie' } }
      await importer.importMappingSet(jsonFile(payload), src, tgt)
      expect(importer.warnings.value.length).toBeGreaterThan(0)

      importer.clearWarnings()
      expect(importer.warnings.value).toEqual([])
    })

    it('surfaces deserializer warnings (unreadable export version)', async () => {
      const src = useSourceSchema()
      const tgt = useTargetSpecs()
      const importer = useImport()

      const payload = { ...exportPayload, metadata: { exportVersion: 'drie' } }
      await importer.importMappingSet(jsonFile(payload), src, tgt)

      expect(importer.warnings.value.some((w) => /exportversie/i.test(w))).toBe(true)
    })
  })
})
