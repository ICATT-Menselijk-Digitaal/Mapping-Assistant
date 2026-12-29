import type { Schema, SchemaField } from '@/domain/schema'
import type { FieldMapping, MismatchType, RuleSource, TransformationRule } from '@/types'
import { alternativeStorageName } from '@/domain/mappingOps'
import { splitFieldId, targetPathOf, type TargetSpec } from '@/domain/targetSpecs'
import { formatAmsterdamTime } from './amsterdamTime'

export interface ExportedSchema {
  name: string
  // The full OpenAPI spec, so the file never depends on a live URL.
  openApiSpec?: unknown
  // Parsed fields, only when there is no spec: a set that came from an older
  // export which carried fields but no spec.
  fields?: SchemaField[]
}

/** One target API spec; `id` is what `ExportedFieldMapping.targetSchemaId` refers to. */
export interface ExportedTargetSchema extends ExportedSchema {
  id: string
}

export interface ExportedTransformationRule {
  expression: string
  label: string
  source: RuleSource
  // Present when the rule was added to resolve a specific mismatch.
  resolvesMismatch?: MismatchType
  // Present when that same rule resolves more than one mismatch.
  alsoResolves?: MismatchType[]
  // Only present when source === 'ai'
  aiExplanation?: string
}

export interface ExportedFieldMapping {
  // null for a source-less ("default-value") coupling — a target field with
  // no source counterpart. Always a string in exports from before Feature #163.
  sourceField: string | null
  // The target schema (`targetSchemas[].id`) `targetField` belongs to. Paths are
  // only unique within one spec. Absent when targetField is null.
  targetSchemaId?: string
  // null for a target-less ("alternative-storage") coupling — a source field
  // whose value goes to alternative storage instead (Feature #194). Always a
  // string in exports from before Feature #194.
  targetField: string | null
  // The alternative storage name (e.g. "PDF"), present once one is configured
  // on a target-less coupling. Carried here rather than as a transformation
  // rule: the migration tool has nothing to compute for it.
  alternativeStorage?: string
  transformations: ExportedTransformationRule[]
  // Problems the user marked as solved without a rule. Absent when there are
  // none, and in exports from before this was stored.
  manuallyResolved?: MismatchType[]
  comment?: string
  commentedAt?: string
}

export interface ExportedAIStatistics {
  totalGenerated: number
  accepted: number
  rejected: number
  rejectedPairs: string[]
}

export interface ExportStatistics {
  ai: ExportedAIStatistics
}

/** Which export this file is, and when it was produced. */
export interface ExportMetadata {
  /** Running count of exports of this coupling set; 1 on the first export. */
  exportVersion: number
  /** Amsterdam time, e.g. "2026-10-21 14:18:12" (see amsterdamTime.ts). */
  exportedAt: string
}

/** Persisted export metadata. A workspace that was never exported has no timestamp. */
export interface ExportMetaState {
  exportVersion: number
  exportedAt: string | null
}

export interface MappingSetExport {
  metadata: ExportMetadata
  sourceSchema: ExportedSchema
  targetSchemas: ExportedTargetSchema[]
  fieldMappings: ExportedFieldMapping[]
  statistics: ExportStatistics
}

export interface SerializeSchemaInput {
  schema: Schema
  rawSpec: unknown | null
}

export interface SerializeTargetInput {
  /** The merged target schema the couplings refer to. */
  schema: Schema
  specs: readonly TargetSpec[]
}

export interface SerializeInput {
  source: SerializeSchemaInput
  target: SerializeTargetInput
  mappings: FieldMapping[]
  aiStats: ExportedAIStatistics
  // Optional so tests that don't care about versioning can omit it; a standalone
  // serialisation counts as a first export. useExport always passes it.
  exportVersion?: number
  exportedAt?: string
}

function exportTransformationRule(rule: TransformationRule): ExportedTransformationRule {
  const out: ExportedTransformationRule = {
    expression: rule.expression,
    label: rule.label,
    source: rule.source,
  }
  if (rule.resolvesMismatch !== undefined) {
    out.resolvesMismatch = rule.resolvesMismatch
  }
  if (rule.alsoResolves !== undefined && rule.alsoResolves.length > 0) {
    out.alsoResolves = [...rule.alsoResolves]
  }
  if (rule.source === 'ai' && rule.aiExplanation !== undefined) {
    out.aiExplanation = rule.aiExplanation
  }
  return out
}

function serializeSchema({ schema, rawSpec }: SerializeSchemaInput): ExportedSchema {
  if (rawSpec === null) return { name: schema.name, fields: [...schema.all()] }
  return { name: schema.name, openApiSpec: rawSpec }
}

function serializeTargetSpec(spec: TargetSpec): ExportedTargetSchema {
  return { id: spec.id, ...serializeSchema(spec), name: spec.name }
}

function exportFieldMapping(
  m: FieldMapping,
  source: { schema: Schema },
  target: { schema: Schema },
): ExportedFieldMapping {
  const targetSchemaId = m.targetFieldId === null ? null : splitFieldId(m.targetFieldId).specId
  const out: ExportedFieldMapping = {
    sourceField:
      m.sourceFieldId === null
        ? null
        : (source.schema.byId(m.sourceFieldId)?.path ?? m.sourceFieldId),
    ...(targetSchemaId !== null ? { targetSchemaId } : {}),
    targetField: m.targetFieldId === null ? null : targetPathOf(target.schema, m.targetFieldId),
    // The alternative storage name is exported as its own field below, not
    // as a rule: the migration tool has nothing to compute for it.
    transformations: m.transformations
      .filter((r) => r.resolvesMismatch !== 'missing-target')
      .map(exportTransformationRule),
  }
  const storage = m.targetFieldId === null ? alternativeStorageName(m) : undefined
  if (storage !== undefined) out.alternativeStorage = storage
  if (m.manuallyResolvedMismatches?.length) {
    out.manuallyResolved = [...m.manuallyResolvedMismatches]
  }
  if (m.comment !== undefined) out.comment = m.comment
  if (m.commentedAt !== undefined) out.commentedAt = m.commentedAt
  return out
}

export function serializeMappingSet(input: SerializeInput): MappingSetExport {
  const { source, target, mappings, aiStats } = input
  return {
    metadata: {
      exportVersion: input.exportVersion ?? 1,
      exportedAt: input.exportedAt ?? formatAmsterdamTime(),
    },
    sourceSchema: serializeSchema(source),
    targetSchemas: target.specs.map(serializeTargetSpec),
    fieldMappings: mappings.map((m) => exportFieldMapping(m, source, target)),
    statistics: { ai: aiStats },
  }
}
