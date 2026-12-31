import { qualifyLegacyPairs, specSlug } from '@/domain/targetSpecs'
import type {
  ExportedAIStatistics,
  ExportedFieldMapping,
  ExportedTargetSchema,
  ExportMetaState,
  MappingSetExport,
} from './exportSerializer'

export class ImportFormatError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ImportFormatError'
  }
}

export interface DeserializeResult {
  payload: MappingSetExport
  /**
   * The file's export metadata, normalised. Kept apart from `payload` because an
   * older export has no timestamp, which `MappingSetExport.metadata` can't express.
   */
  exportMeta: ExportMetaState
  warnings: string[]
}

const NEVER_EXPORTED: ExportMetaState = { exportVersion: 0, exportedAt: null }

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

const UNREADABLE_EXPORT_VERSION_WARNING =
  'De exportversie in dit bestand is onleesbaar. De volgende export krijgt versie 1.'

function isExportVersion(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0
}

// Exports from before Feature #198 have no metadata block: they count as
// export version 0, so the next export becomes version 1. A metadata block
// whose version can't be read is treated the same way, but with a warning.
function readExportMeta(metadata: unknown, warnings: string[]): ExportMetaState {
  if (metadata === undefined) return { ...NEVER_EXPORTED }
  if (!isObject(metadata) || !isExportVersion(metadata.exportVersion)) {
    warnings.push(UNREADABLE_EXPORT_VERSION_WARNING)
    return { ...NEVER_EXPORTED }
  }
  return {
    exportVersion: metadata.exportVersion,
    exportedAt: typeof metadata.exportedAt === 'string' ? metadata.exportedAt : null,
  }
}

function isField(v: unknown): boolean {
  return (
    isObject(v) &&
    typeof v.id === 'string' &&
    typeof v.name === 'string' &&
    typeof v.path === 'string'
  )
}

// A schema with neither a spec nor fields is an older export that only stored
// a URL. That's allowed here; schemaSnapshot.ts decides whether it can be restored.
function checkSchema(schema: Record<string, unknown>, label: string): void {
  if (schema.openApiSpec !== undefined && !isObject(schema.openApiSpec))
    throw new ImportFormatError(`de OpenAPI-specificatie van het ${label} is onleesbaar.`)
  if (
    schema.fields !== undefined &&
    !(Array.isArray(schema.fields) && schema.fields.every(isField))
  )
    throw new ImportFormatError(`de velden van het ${label} zijn onleesbaar.`)
}

/**
 * The file's target schemas. Exports from before several target specs could be
 * loaded have a single `targetSchema` without an id; it becomes a list of one.
 */
function readTargetSchemas(raw: Record<string, unknown>): ExportedTargetSchema[] {
  if (raw.targetSchemas === undefined) {
    if (!isObject(raw.targetSchema))
      throw new ImportFormatError('Invalid import: missing targetSchemas')
    checkSchema(raw.targetSchema, 'doelschema')
    const name =
      typeof raw.targetSchema.name === 'string' && raw.targetSchema.name
        ? raw.targetSchema.name
        : 'Doelschema'
    return [{ ...raw.targetSchema, id: specSlug(name), name }]
  }

  if (!Array.isArray(raw.targetSchemas) || raw.targetSchemas.length === 0)
    throw new ImportFormatError("de doelschema's ontbreken of zijn onleesbaar.")
  const ids = new Set<string>()
  return raw.targetSchemas.map((schema: unknown, i) => {
    if (
      !isObject(schema) ||
      typeof schema.id !== 'string' ||
      schema.id === '' ||
      typeof schema.name !== 'string'
    )
      throw new ImportFormatError(`doelschema ${i + 1} is onleesbaar.`)
    if (ids.has(schema.id))
      throw new ImportFormatError(`doelschema-id "${schema.id}" komt meer dan één keer voor.`)
    ids.add(schema.id)
    checkSchema(schema, `doelschema "${schema.name}"`)
    return schema as unknown as ExportedTargetSchema
  })
}

function isFieldRef(v: unknown): boolean {
  return v === null || typeof v === 'string'
}

function isFieldMapping(v: unknown): boolean {
  return (
    isObject(v) &&
    isFieldRef(v.sourceField) &&
    isFieldRef(v.targetField) &&
    Array.isArray(v.transformations) &&
    v.transformations.every((t) => isObject(t) && typeof t.expression === 'string')
  )
}

// Statistics are not the user's work, so a file without them still imports.
function readAiStatistics(statistics: unknown): ExportedAIStatistics {
  const ai = isObject(statistics) && isObject(statistics.ai) ? statistics.ai : {}
  const count = (v: unknown) => (typeof v === 'number' ? v : 0)
  return {
    totalGenerated: count(ai.totalGenerated),
    accepted: count(ai.accepted),
    rejected: count(ai.rejected),
    rejectedPairs: Array.isArray(ai.rejectedPairs)
      ? ai.rejectedPairs.filter((p) => typeof p === 'string')
      : [],
  }
}

/** Checks the whole file up front, so an import never fails halfway through replacing the workspace. */
export function deserializeMappingSet(raw: unknown): DeserializeResult {
  if (!isObject(raw)) throw new ImportFormatError('Invalid import: payload is not an object')

  const warnings: string[] = []

  if (!isObject(raw.sourceSchema))
    throw new ImportFormatError('Invalid import: missing sourceSchema')
  if (!Array.isArray(raw.fieldMappings))
    throw new ImportFormatError('Invalid import: missing fieldMappings')

  checkSchema(raw.sourceSchema, 'bronschema')
  const targetSchemas = readTargetSchemas(raw)
  const unreadable = raw.fieldMappings.findIndex((m) => !isFieldMapping(m))
  if (unreadable !== -1) throw new ImportFormatError(`koppeling ${unreadable + 1} is onleesbaar.`)

  let fieldMappings = raw.fieldMappings as ExportedFieldMapping[]
  const ai = readAiStatistics(raw.statistics)
  const legacySchemaId = raw.targetSchemas === undefined ? targetSchemas[0]!.id : null
  if (legacySchemaId !== null) {
    fieldMappings = fieldMappings.map((m) =>
      m.targetField === null ? m : { ...m, targetSchemaId: legacySchemaId },
    )
    ai.rejectedPairs = qualifyLegacyPairs(ai.rejectedPairs, legacySchemaId)
  } else {
    // Without the schema id a path could mean a field in any of the schemas.
    const unlinked = fieldMappings.findIndex(
      (m) => m.targetField !== null && typeof m.targetSchemaId !== 'string',
    )
    if (unlinked !== -1)
      throw new ImportFormatError(`koppeling ${unlinked + 1} noemt geen doelschema.`)
  }

  const exportMeta = readExportMeta(raw.metadata, warnings)
  const { targetSchema: _legacy, ...rest } = raw
  const payload = {
    ...rest,
    targetSchemas,
    fieldMappings,
    statistics: { ai },
  } as unknown as MappingSetExport

  return { payload, exportMeta, warnings }
}
