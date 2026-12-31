/**
 * The persisted entities, each behind the same remote-resource seam. This is the
 * one place that names a storage key + codec per entity; stores and composables
 * consume the resources and never touch the backend directly.
 */
import { EMPTY_SCHEMA, type Schema } from '@/domain/schema'
import { buildSchemaFromFields } from '@/utils/schemaFromFields'
import {
  colorIndexFor,
  qualifyLegacyMappings,
  qualifyLegacyPairs,
  specSlug,
  type TargetSpec,
} from '@/domain/targetSpecs'
import type { SchemaField } from '@/types/schema'
import type { FieldMapping } from '@/types/mapping'
import type { ExportedAIStatistics, ExportMetaState } from '@/utils/exportSerializer'
import { queryKeys } from '@/composables/queries/queryKeys'
import { defineRemoteResource, getRegistry, type ResourceCodec } from './resource'

/** Flat, serialisable form of a loaded schema (the runtime Schema has methods). */
export interface StoredSchema {
  name: string
  fields: SchemaField[]
  rawSpec: unknown | null
}

/**
 * A loaded schema plus the full OpenAPI spec it was parsed from — the schema
 * resource's domain value. The spec is always the local copy: the URL it may
 * have been loaded from is deliberately not kept. `rawSpec` is null only for a
 * set imported from an older export that carried parsed fields but no spec.
 */
export interface SchemaSnapshot {
  schema: Schema
  rawSpec: unknown | null
}

export function emptySnapshot(): SchemaSnapshot {
  return { schema: EMPTY_SCHEMA, rawSpec: null }
}

// The runtime Schema is a frozen object with methods and is not serialisable, so
// we store the flat field list and rebuild the Schema on read.
const schemaCodec: ResourceCodec<SchemaSnapshot, StoredSchema> = {
  encode: (snapshot) => ({
    name: snapshot.schema.name,
    fields: [...snapshot.schema.all()],
    rawSpec: snapshot.rawSpec,
  }),
  decode: (stored) => ({
    schema: buildSchemaFromFields(stored.name, stored.fields),
    rawSpec: stored.rawSpec ?? null,
  }),
}

/** One loaded target spec in storage. */
export interface StoredTargetSpec extends StoredSchema {
  id: string
  colorIndex: number
}

// Before several target specs could be loaded, the target was stored as one
// StoredSchema. It is read as a list of one; loadAll() then links the stored
// couplings to it.
const targetSpecsCodec: ResourceCodec<TargetSpec[], StoredTargetSpec[] | StoredSchema> = {
  encode: (specs) =>
    specs.map((spec) => ({
      ...schemaCodec.encode({ schema: spec.schema, rawSpec: spec.rawSpec }),
      id: spec.id,
      name: spec.name,
      colorIndex: spec.colorIndex,
    })),
  decode: (stored) => {
    if (Array.isArray(stored)) {
      return stored.map((s) => ({
        ...schemaCodec.decode(s),
        id: s.id,
        name: s.name,
        colorIndex: s.colorIndex,
      }))
    }
    const snapshot = schemaCodec.decode(stored)
    if (snapshot.rawSpec === null && stored.fields.length === 0) return []
    const name = stored.name || 'Doelschema'
    return [{ ...snapshot, id: specSlug(name), name, colorIndex: colorIndexFor([]) }]
  },
}

export function emptyAiStats(): ExportedAIStatistics {
  return { totalGenerated: 0, accepted: 0, rejected: 0, rejectedPairs: [] }
}

export const mappingsResource = defineRemoteResource<FieldMapping[]>({
  key: queryKeys.mappings,
  storageKey: 'mappings',
  initial: () => [],
})

export const sourceSchemaResource = defineRemoteResource<SchemaSnapshot, StoredSchema>({
  key: queryKeys.schemas.source,
  storageKey: 'sourceSchema',
  initial: emptySnapshot,
  codec: schemaCodec,
})

/** The loaded target specs, in the order they were added. */
export const targetSpecsResource = defineRemoteResource<
  TargetSpec[],
  StoredTargetSpec[] | StoredSchema
>({
  key: queryKeys.schemas.target,
  storageKey: 'targetSchema',
  initial: () => [],
  codec: targetSpecsCodec,
})

export const aiStatsResource = defineRemoteResource<ExportedAIStatistics>({
  key: queryKeys.aiStats,
  storageKey: 'aiStats',
  initial: emptyAiStats,
})

/** The last export's version and time, so the next export continues the count. */
export const exportMetaResource = defineRemoteResource<ExportMetaState>({
  key: queryKeys.exportMeta,
  storageKey: 'exportMeta',
  initial: () => ({ exportVersion: 0, exportedAt: null }),
})

/** True when any resource's stored data couldn't be read. */
export function hasLoadError(): boolean {
  return getRegistry().some((r) => r.loadError.value)
}

/** Allow saving again after a failed load, once the user agreed to replace the stored data. */
export function discardUnreadableData(): void {
  for (const r of getRegistry()) r.loadError.value = null
}

/**
 * Couplings and rejected AI pairs stored before several target specs could be
 * loaded don't say which spec their target field is in. There was only one
 * then, so they belong to the first spec.
 */
function linkLegacyDataToSpec(): void {
  const spec = targetSpecsResource.current()[0]
  if (!spec) return
  const mappings = mappingsResource.current()
  const linkedMappings = qualifyLegacyMappings(mappings, spec.id)
  if (linkedMappings !== mappings) mappingsResource.write(linkedMappings)

  const stats = aiStatsResource.current()
  const rejectedPairs = qualifyLegacyPairs(stats.rejectedPairs, spec.id)
  if (rejectedPairs !== stats.rejectedPairs) aiStatsResource.write({ ...stats, rejectedPairs })
}

/** Hydrate every resource from IndexedDB — call once on app mount. */
export async function loadAll(): Promise<void> {
  await Promise.all(getRegistry().map((r) => r.load()))
  linkLegacyDataToSpec()
}
