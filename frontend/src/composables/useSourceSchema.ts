import { computed, ref } from 'vue'
import { withSpec, type Schema } from '@/domain/schema'
import type { ExportedSchema } from '@/utils/exportSerializer'
import {
  displayedSchemaOf,
  fetchSpec,
  parseSpecContent,
  snapshotFromExport as readSnapshot,
} from '@/utils/schemaSnapshot'
import { emptySnapshot, sourceSchemaResource, type SchemaSnapshot } from '@/api/resources'
import { useAISuggestions } from './useAISuggestions'
import { useMappings } from './useMappings'

// There is only one source spec, so a fixed id and colour will do. The colour is
// the blue of the "Bron" badge, which no target spec has.
const SOURCE_SPEC_ID = 'bron'
const SOURCE_SPEC_COLOR = '#1e40af'

/**
 * The source schema. `schema` and `rawSpec` are reactive projections of the
 * schema resource; transient error/loading flags stay local. Loading a schema
 * saves the full spec locally through the resource. A URL is only fetched when
 * the user loads it: reloads, exports and imports use the local copy.
 * There is always at most one source spec; the target side can hold several,
 * see useTargetSpecs.
 */
export function useSourceSchema() {
  const resource = sourceSchemaResource
  const schema = computed<Schema>(() => resource.state.value.schema)
  const rawSpec = computed<unknown | null>(() => resource.state.value.rawSpec)
  // A spec with only inline schemas has no fields in `schema`, but it is loaded.
  const isLoaded = computed(() => rawSpec.value !== null || schema.value.all().length > 0)
  const error = ref<string | null>(null)
  const isLoading = ref(false)

  const displayedSchema = computed<Schema>(() => {
    const displayed = displayedSchemaOf(resource.state.value, 'source')
    if (!isLoaded.value) return displayed
    return withSpec(displayed, {
      id: SOURCE_SPEC_ID,
      name: schema.value.name || 'Bronschema',
      color: SOURCE_SPEC_COLOR,
    })
  })

  // On failure the current schema stays: a failed load must not cost the user their work.
  async function loadWith(read: () => Promise<SchemaSnapshot>, fallback: string): Promise<void> {
    isLoading.value = true
    error.value = null
    try {
      resource.write(await read())
    } catch (e) {
      error.value = e instanceof Error ? e.message : fallback
    } finally {
      isLoading.value = false
    }
  }

  function loadFromFile(file: File): Promise<void> {
    return loadWith(
      async () => parseSpecContent(await file.text(), 'source'),
      'Kon bestand niet verwerken',
    )
  }

  function loadFromUrl(url: string): Promise<void> {
    return loadWith(() => fetchSpec(url, 'source'), 'Kon URL niet ophalen')
  }

  /** Remove the source spec together with everything that refers to its fields. */
  function remove(): void {
    useMappings().removeMappingsOfSource()
    useAISuggestions().removeAllSuggestions()
    resource.write(emptySnapshot())
    error.value = null
  }

  /**
   * The schema an import file describes, without applying it yet. Throws
   * ImportFormatError when it can't be restored.
   */
  function snapshotFromExport(exported: ExportedSchema): SchemaSnapshot {
    const current = resource.state.value
    const matches = isLoaded.value && current.schema.name === exported.name
    return readSnapshot(exported, 'bronschema', matches ? current : undefined)
  }

  function restore(snapshot: SchemaSnapshot): void {
    resource.write(snapshot)
    error.value = null
  }

  /** Hydrate the persisted schema for the active workspace. */
  function load(): Promise<unknown> {
    return resource.load()
  }

  return {
    schema,
    rawSpec,
    isLoaded,
    error,
    isLoading,
    load,
    loadFromFile,
    loadFromUrl,
    remove,
    snapshotFromExport,
    restore,
    displayedSchema,
  }
}
