import { ref } from 'vue'
import { discardUnreadableData, exportMetaResource, type SchemaSnapshot } from '@/api/resources'
import type { TargetSpec } from '@/domain/targetSpecs'
import type { MappingSetImported } from '@/domain/events/MappingSetImported'
import type { ExportMetaState, MappingSetExport } from '@/utils/exportSerializer'
import { deserializeMappingSet, ImportFormatError } from '@/utils/importDeserializer'
import { useMappings } from './useMappings'
import { useAISuggestions } from './useAISuggestions'
import type { useSourceSchema } from './useSourceSchema'
import type { useTargetSpecs } from './useTargetSpecs'

export type SourceSchemaHandle = ReturnType<typeof useSourceSchema>
export type TargetSpecsHandle = ReturnType<typeof useTargetSpecs>

export function useImport() {
  const lastEvent = ref<MappingSetImported | null>(null)
  const error = ref<string | null>(null)
  const warnings = ref<string[]>([])

  async function importMappingSet(
    file: File,
    source: SourceSchemaHandle,
    target: TargetSpecsHandle,
  ): Promise<MappingSetExport | null> {
    error.value = null
    warnings.value = []

    const text = await file.text()
    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch {
      error.value = 'Ongeldig importbestand: geen geldige JSON.'
      return null
    }

    let payload: MappingSetExport
    let exportMeta: ExportMetaState
    let sourceSnapshot: SchemaSnapshot
    let targetSpecs: TargetSpec[]
    try {
      const result = deserializeMappingSet(parsed)
      payload = result.payload
      exportMeta = result.exportMeta
      sourceSnapshot = source.snapshotFromExport(payload.sourceSchema)
      targetSpecs = target.specsFromExport(payload.targetSchemas)
      warnings.value = result.warnings
    } catch (e) {
      if (e instanceof ImportFormatError) {
        error.value = `Ongeldig importbestand: ${e.message}`
        return null
      }
      throw e
    }

    // Everything above can fail and leaves the workspace untouched; from here
    // on the whole workspace is replaced.
    discardUnreadableData()
    source.restore(sourceSnapshot)
    target.restore(targetSpecs)

    const mappingsStore = useMappings()
    // Couplings are made on the displayed fields, so that's what they resolve against.
    mappingsStore.restoreMappings(
      payload.fieldMappings,
      source.displayedSchema.value,
      target.displayedSchema.value,
    )

    const aiStore = useAISuggestions()
    aiStore.restoreStatistics(payload.statistics.ai)

    exportMetaResource.write(exportMeta)

    lastEvent.value = {
      type: 'MappingSetImported',
      payload,
      timestamp: new Date().toISOString(),
    }

    return payload
  }

  function clearError() {
    error.value = null
  }

  function clearWarnings() {
    warnings.value = []
  }

  return { importMappingSet, lastEvent, error, warnings, clearError, clearWarnings }
}
