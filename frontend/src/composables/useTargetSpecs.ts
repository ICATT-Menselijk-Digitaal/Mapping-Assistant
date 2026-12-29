import { computed, ref } from 'vue'
import type { Schema } from '@/domain/schema'
import { createTargetSpec, mergeTargetSpecs, type TargetSpec } from '@/domain/targetSpecs'
import type { ExportedTargetSchema } from '@/utils/exportSerializer'
import {
  displayedSchemaOf,
  fetchSpec,
  parseSpecContent,
  snapshotFromExport,
} from '@/utils/schemaSnapshot'
import { targetSpecsResource, type SchemaSnapshot } from '@/api/resources'
import { useAISuggestions } from './useAISuggestions'
import { useMappings } from './useMappings'

// Parsing a large spec is slow and a TargetSpec never changes, so adding or
// removing one spec doesn't parse the others again.
const displayedSchemas = new WeakMap<TargetSpec, Schema>()

function displayedSchemaOfSpec(spec: TargetSpec): Schema {
  let schema = displayedSchemas.get(spec)
  if (!schema) {
    schema = displayedSchemaOf(spec, 'target')
    displayedSchemas.set(spec, schema)
  }
  return schema
}

/**
 * The target side: any number of API specs, shown and coupled as one merged
 * schema (see domain/targetSpecs.ts). Loading a spec adds it to the ones that
 * are already there. As on the source side, a URL is only fetched when the user
 * loads it and the full spec is kept locally.
 */
export function useTargetSpecs() {
  const specs = computed<readonly TargetSpec[]>(() => targetSpecsResource.state.value)
  const displayedSchema = computed<Schema>(() =>
    mergeTargetSpecs(specs.value.map((s) => ({ ...s, schema: displayedSchemaOfSpec(s) }))),
  )
  const error = ref<string | null>(null)
  const isLoading = ref(false)

  function add(snapshot: SchemaSnapshot): void {
    // Read after the file or URL was read, so two loads at once both count.
    const current = targetSpecsResource.current()
    const json = JSON.stringify(snapshot.rawSpec)
    const same = current.find((s) => JSON.stringify(s.rawSpec) === json)
    if (same) throw new Error(`Dit doelschema is al geladen: "${same.name}"`)
    targetSpecsResource.write([...current, createTargetSpec(current, snapshot)])
  }

  // On failure the loaded specs stay: a failed load must not cost the user their work.
  async function loadWith(read: () => Promise<SchemaSnapshot>, fallback: string): Promise<void> {
    isLoading.value = true
    error.value = null
    try {
      add(await read())
    } catch (e) {
      error.value = e instanceof Error ? e.message : fallback
    } finally {
      isLoading.value = false
    }
  }

  function loadFromFile(file: File): Promise<void> {
    return loadWith(
      async () => parseSpecContent(await file.text(), 'target'),
      'Kon bestand niet verwerken',
    )
  }

  function loadFromUrl(url: string): Promise<void> {
    return loadWith(() => fetchSpec(url, 'target'), 'Kon URL niet ophalen')
  }

  /** Remove a spec together with everything that refers to its fields. */
  function removeSpec(id: string): void {
    useMappings().removeMappingsOfSpec(id)
    useAISuggestions().removeSuggestionsOfSpec(id)
    targetSpecsResource.write(targetSpecsResource.current().filter((s) => s.id !== id))
    error.value = null
  }

  /**
   * The specs an import file describes, without applying them yet. Throws
   * ImportFormatError when one can't be restored.
   */
  function specsFromExport(exported: readonly ExportedTargetSchema[]): TargetSpec[] {
    return exported.map((e, colorIndex) => {
      const loaded = specs.value.find((s) => s.name === e.name)
      const { schema, rawSpec } = snapshotFromExport(e, 'doelschema', loaded)
      return { id: e.id, name: e.name || e.id, colorIndex, schema, rawSpec }
    })
  }

  function restore(next: TargetSpec[]): void {
    targetSpecsResource.write(next)
    error.value = null
  }

  return {
    specs,
    displayedSchema,
    error,
    isLoading,
    loadFromFile,
    loadFromUrl,
    removeSpec,
    specsFromExport,
    restore,
  }
}
