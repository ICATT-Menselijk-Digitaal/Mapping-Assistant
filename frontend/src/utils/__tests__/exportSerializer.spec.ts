import { describe, it, expect } from 'vitest'
import { serializeMappingSet, type ExportedFieldMapping } from '../exportSerializer'
import { makeAlternativeStorageRule, restoreMappings } from '@/domain/mappingOps'
import { createTargetSpec } from '@/domain/targetSpecs'
import { buildSchema, type SchemaFieldNode } from '@/domain/schema'
import type { FieldMapping, TransformationRule } from '@/types'

function node(
  overrides: Partial<SchemaFieldNode> & { name: string; id: string; path: string },
): SchemaFieldNode {
  return { dataType: 'string', required: false, ...overrides }
}

const sourceSchema = buildSchema('Source', [
  node({ name: 'customerId', id: 'customerId', path: 'customerId' }),
  node({ name: 'name', id: 'name', path: 'name' }),
])

const targetSchema = buildSchema('Target', [
  node({ name: 'id', id: 'id', path: 'id' }),
  node({ name: 'fullName', id: 'fullName', path: 'fullName' }),
])

const truncationRule: TransformationRule = {
  id: 'r1',
  expression: 'substring(0, 10)',
  label: 'Truncate',
  source: 'mismatch-solution',
  resolvesMismatch: 'truncate',
  solutionParams: { type: 'truncate', maxLength: 10 },
}

const aiRule: TransformationRule = {
  id: 'r2',
  expression: '$uppercase(name)',
  label: 'Uppercase name',
  source: 'ai',
  aiExplanation: 'Target expects upper case per schema description.',
}

const mappings: FieldMapping[] = [
  {
    id: 'm1',
    sourceFieldId: 'customerId',
    targetFieldId: 'id',
    transformations: [truncationRule, aiRule],
    status: 'confirmed',
  },
  {
    id: 'm2',
    sourceFieldId: 'name',
    targetFieldId: 'fullName',
    transformations: [],
    status: 'rejected',
  },
]

const emptyAiStats = { totalGenerated: 0, accepted: 0, rejected: 0, rejectedPairs: [] }

describe('serializeMappingSet', () => {
  // Scenario: The export records the exact moment it was produced
  it('writes the export version and an Amsterdam timestamp into a metadata block', () => {
    const result = serializeMappingSet({
      source: { schema: sourceSchema, rawSpec: null },
      target: { schema: targetSchema, specs: [] },
      mappings,
      aiStats: emptyAiStats,
      exportVersion: 3,
    })
    expect(result.metadata.exportVersion).toBe(3)
    expect(result.metadata.exportedAt).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
  })

  it('replaces the former top-level version and exportedAt fields', () => {
    const result = serializeMappingSet({
      source: { schema: sourceSchema, rawSpec: null },
      target: { schema: targetSchema, specs: [] },
      mappings: [],
      aiStats: emptyAiStats,
    })
    expect(result).not.toHaveProperty('version')
    expect(result).not.toHaveProperty('exportedAt')
  })

  it('defaults to export version 1 when no version is supplied', () => {
    const result = serializeMappingSet({
      source: { schema: sourceSchema, rawSpec: null },
      target: { schema: targetSchema, specs: [] },
      mappings: [],
      aiStats: emptyAiStats,
    })
    expect(result.metadata.exportVersion).toBe(1)
  })

  it('exports the full OpenAPI spec and never a source URL', () => {
    const spec = { openapi: '3.0.0', components: { schemas: { Zaak: { type: 'object' } } } }
    const result = serializeMappingSet({
      source: { schema: sourceSchema, rawSpec: spec },
      target: {
        schema: targetSchema,
        specs: [createTargetSpec([], { schema: targetSchema, rawSpec: spec })],
      },
      mappings: [],
      aiStats: emptyAiStats,
    })
    expect(result.sourceSchema).toEqual({ name: 'Source', openApiSpec: spec })
    expect(result.targetSchemas).toEqual([{ id: 'target', name: 'Target', openApiSpec: spec }])
  })

  it('falls back to the parsed fields when there is no spec (set from an older export)', () => {
    const result = serializeMappingSet({
      source: { schema: sourceSchema, rawSpec: null },
      target: { schema: targetSchema, specs: [] },
      mappings: [],
      aiStats: emptyAiStats,
    })
    expect(result.sourceSchema.fields).toHaveLength(2)
    expect(result.sourceSchema).not.toHaveProperty('openApiSpec')
    expect(result.sourceSchema).not.toHaveProperty('sourceUrl')
  })

  it('exports mismatch-solution rules with the resolvesMismatch type preserved', () => {
    const result = serializeMappingSet({
      source: { schema: sourceSchema, rawSpec: null },
      target: { schema: targetSchema, specs: [] },
      mappings,
      aiStats: emptyAiStats,
    })
    expect(result.fieldMappings).toHaveLength(2)
    expect(result.fieldMappings[0]!.transformations[0]).toEqual({
      expression: 'substring(0, 10)',
      label: 'Truncate',
      source: 'mismatch-solution',
      resolvesMismatch: 'truncate',
    })
    expect(result.fieldMappings[1]).toEqual({
      sourceField: 'name',
      targetField: 'fullName',
      transformations: [],
    })
  })

  it('exports every problem a combined rule resolves', () => {
    const combined: TransformationRule = { ...truncationRule, alsoResolves: ['default'] }
    const result = serializeMappingSet({
      source: { schema: sourceSchema, rawSpec: null },
      target: { schema: targetSchema, specs: [] },
      mappings: [{ ...mappings[0]!, transformations: [combined, truncationRule] }],
      aiStats: emptyAiStats,
    })
    const [first, second] = result.fieldMappings[0]!.transformations
    expect(first).toMatchObject({ resolvesMismatch: 'truncate', alsoResolves: ['default'] })
    expect(second).not.toHaveProperty('alsoResolves')
  })

  it('strips id and solutionParams from exported rules', () => {
    const result = serializeMappingSet({
      source: { schema: sourceSchema, rawSpec: null },
      target: { schema: targetSchema, specs: [] },
      mappings,
      aiStats: emptyAiStats,
    })
    const exportedRule = result.fieldMappings[0]!.transformations[0]!
    expect(exportedRule).not.toHaveProperty('id')
    expect(exportedRule).not.toHaveProperty('solutionParams')
  })

  it('omits resolvesMismatch on rules that do not resolve a mismatch', () => {
    const result = serializeMappingSet({
      source: { schema: sourceSchema, rawSpec: null },
      target: { schema: targetSchema, specs: [] },
      mappings,
      aiStats: emptyAiStats,
    })
    const aiExported = result.fieldMappings[0]!.transformations[1]!
    expect(aiExported).not.toHaveProperty('resolvesMismatch')
  })

  it('includes aiExplanation only when the rule source is ai', () => {
    const result = serializeMappingSet({
      source: { schema: sourceSchema, rawSpec: null },
      target: { schema: targetSchema, specs: [] },
      mappings,
      aiStats: emptyAiStats,
    })
    const [exportedTruncation, exportedAi] = result.fieldMappings[0]!.transformations
    expect(exportedTruncation).not.toHaveProperty('aiExplanation')
    expect(exportedAi).toEqual({
      expression: '$uppercase(name)',
      label: 'Uppercase name',
      source: 'ai',
      aiExplanation: 'Target expects upper case per schema description.',
    })
  })

  it('does not include a status field on exported mappings', () => {
    const result = serializeMappingSet({
      source: { schema: sourceSchema, rawSpec: null },
      target: { schema: targetSchema, specs: [] },
      mappings,
      aiStats: emptyAiStats,
    })
    for (const m of result.fieldMappings) {
      expect(m).not.toHaveProperty('status')
    }
  })

  it('includes AI suggestion statistics verbatim', () => {
    const result = serializeMappingSet({
      source: { schema: sourceSchema, rawSpec: null },
      target: { schema: targetSchema, specs: [] },
      mappings: [],
      aiStats: { totalGenerated: 7, accepted: 3, rejected: 2, rejectedPairs: ['a::b', 'c::d'] },
    })
    expect(result.statistics.ai).toEqual({
      totalGenerated: 7,
      accepted: 3,
      rejected: 2,
      rejectedPairs: ['a::b', 'c::d'],
    })
  })

  it('does not include a derivable mappings stats block', () => {
    const result = serializeMappingSet({
      source: { schema: sourceSchema, rawSpec: null },
      target: { schema: targetSchema, specs: [] },
      mappings,
      aiStats: emptyAiStats,
    })
    expect(result.statistics).not.toHaveProperty('mappings')
  })

  it('produces an empty fieldMappings list when no mappings are provided', () => {
    const result = serializeMappingSet({
      source: { schema: sourceSchema, rawSpec: null },
      target: { schema: targetSchema, specs: [] },
      mappings: [],
      aiStats: emptyAiStats,
    })
    expect(result.fieldMappings).toHaveLength(0)
  })

  // Scenario: A comment survives export and import
  it('includes comment and commentedAt when present', () => {
    const withComment: FieldMapping[] = [
      {
        id: 'm3',
        sourceFieldId: 'customerId',
        targetFieldId: 'id',
        transformations: [],
        status: 'confirmed',
        comment: 'Belangrijke context',
        commentedAt: '2026-01-01T00:00:00.000Z',
      },
    ]
    const result = serializeMappingSet({
      source: { schema: sourceSchema, rawSpec: null },
      target: { schema: targetSchema, specs: [] },
      mappings: withComment,
      aiStats: emptyAiStats,
    })
    expect(result.fieldMappings[0]!.comment).toBe('Belangrijke context')
    expect(result.fieldMappings[0]!.commentedAt).toBe('2026-01-01T00:00:00.000Z')
  })

  it('keeps problems the user marked as solved through export and import', () => {
    const base = { transformations: [], status: 'confirmed' as const }
    const result = serializeMappingSet({
      source: { schema: sourceSchema, rawSpec: null },
      target: { schema: targetSchema, specs: [] },
      mappings: [
        {
          ...base,
          id: 'm4',
          sourceFieldId: 'customerId',
          targetFieldId: 'id',
          manuallyResolvedMismatches: ['default'],
        },
        { ...base, id: 'm5', sourceFieldId: 'customerId', targetFieldId: 'id' },
        {
          ...base,
          id: 'm6',
          sourceFieldId: 'customerId',
          targetFieldId: 'id',
          manuallyResolvedMismatches: [], // marked, then undone
        },
      ],
      aiStats: emptyAiStats,
    })
    expect(result.fieldMappings[0]!.manuallyResolved).toEqual(['default'])
    expect(result.fieldMappings[1]).not.toHaveProperty('manuallyResolved')
    expect(result.fieldMappings[2]).not.toHaveProperty('manuallyResolved')

    const file = JSON.parse(JSON.stringify(result.fieldMappings))
    const restored = restoreMappings(file, sourceSchema, targetSchema)
    expect(restored[0]!.manuallyResolvedMismatches).toEqual(['default'])
    expect(restored[1]).not.toHaveProperty('manuallyResolvedMismatches')
  })

  it.each([['default'], [['onbekend', 3, 'missing-target']], [null]])(
    'ignores unreadable marks in an import: %j',
    (manuallyResolved) => {
      const file = [
        { sourceField: 'customerId', targetField: 'id', transformations: [], manuallyResolved },
      ] as unknown as ExportedFieldMapping[]
      const [restored] = restoreMappings(file, sourceSchema, targetSchema)
      expect(restored).not.toHaveProperty('manuallyResolvedMismatches')
    },
  )

  it('omits comment and commentedAt when absent', () => {
    const result = serializeMappingSet({
      source: { schema: sourceSchema, rawSpec: null },
      target: { schema: targetSchema, specs: [] },
      mappings,
      aiStats: emptyAiStats,
    })
    expect(result.fieldMappings[0]).not.toHaveProperty('comment')
    expect(result.fieldMappings[0]).not.toHaveProperty('commentedAt')
  })

  it('uses the provided exportedAt when supplied (deterministic for tests)', () => {
    const result = serializeMappingSet({
      source: { schema: sourceSchema, rawSpec: null },
      target: { schema: targetSchema, specs: [] },
      mappings: [],
      aiStats: emptyAiStats,
      exportedAt: '2026-10-14T09:32:00.000Z',
    })
    expect(result.metadata.exportedAt).toBe('2026-10-14T09:32:00.000Z')
  })

  // Feature #163: source-less ("default-value") coupling export. Its default
  // value is a transformation rule, like any other mismatch solution — no
  // separate field to export.
  it('exports a source-less coupling with sourceField null, carrying its default-value rule', () => {
    const sourceless: FieldMapping = {
      id: 'm3',
      sourceFieldId: null,
      targetFieldId: 'fullName',
      transformations: [
        {
          id: 'r3',
          expression: '"onbekend"',
          label: 'Standaardwaarde: onbekend',
          source: 'mismatch-solution',
          resolvesMismatch: 'missing-source',
        },
      ],
      status: 'confirmed',
    }
    const result = serializeMappingSet({
      source: { schema: sourceSchema, rawSpec: null },
      target: { schema: targetSchema, specs: [] },
      mappings: [sourceless],
      aiStats: emptyAiStats,
    })
    expect(result.fieldMappings[0]!.sourceField).toBeNull()
    expect(result.fieldMappings[0]!.targetField).toBe('fullName')
    expect(result.fieldMappings[0]!.transformations[0]!.resolvesMismatch).toBe('missing-source')
  })

  // Scenario: The exported koppelingsset records the alternative storage without a target field
  it('exports a target-less coupling with targetField null and its alternative storage name', () => {
    const targetless: FieldMapping = {
      id: 'm4',
      sourceFieldId: 'name',
      targetFieldId: null,
      transformations: [
        { ...truncationRule, id: 'r4' },
        { ...makeAlternativeStorageRule('name', 'PDF'), id: 'r5' },
      ],
      status: 'confirmed',
    }
    const result = serializeMappingSet({
      source: { schema: sourceSchema, rawSpec: null },
      target: { schema: targetSchema, specs: [] },
      mappings: [targetless],
      aiStats: emptyAiStats,
    })
    const exported = result.fieldMappings[0]!
    expect(exported.sourceField).toBe('name')
    expect(exported.targetField).toBeNull()
    expect(exported.alternativeStorage).toBe('PDF')
    // The name is not repeated as a rule; other rules still export as usual.
    expect(exported.transformations.map((t) => t.label)).toEqual(['Truncate'])
  })

  it('exports an unnamed target-less coupling without an alternativeStorage field', () => {
    const result = serializeMappingSet({
      source: { schema: sourceSchema, rawSpec: null },
      target: { schema: targetSchema, specs: [] },
      mappings: [
        {
          id: 'm5',
          sourceFieldId: 'name',
          targetFieldId: null,
          transformations: [],
          status: 'confirmed',
        },
      ],
      aiStats: emptyAiStats,
    })
    expect(result.fieldMappings[0]!.targetField).toBeNull()
    expect('alternativeStorage' in result.fieldMappings[0]!).toBe(false)
  })
})
