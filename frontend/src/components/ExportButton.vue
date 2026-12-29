<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import type { Schema } from '@/domain/schema'
import type { TargetSpec } from '@/domain/targetSpecs'
import { findIncompleteObjects, type IncompleteObject } from '@/domain/requiredFields'
import { useExport } from '@/composables/useExport'
import { useMappings } from '@/composables/useMappings'
import { downloadAsJson } from '@/utils/downloadHelper'
import type { ExportMetadata } from '@/utils/exportSerializer'
import { parseAmsterdamTime } from '@/utils/amsterdamTime'
import IncompleteExportDialog from './IncompleteExportDialog.vue'

const props = defineProps<{
  sourceSchema: Schema
  targetSchema: Schema
  sourceSpec: unknown | null
  targetSpecs: readonly TargetSpec[]
}>()

const { exportMappingSet } = useExport()
const mappingsStore = useMappings()

const canExport = computed(
  () => props.sourceSchema.all().length > 0 && props.targetSchema.all().length > 0,
)

// Same look as the import toast in ImportButton.vue, but stays longer so the
// version and time can be read. Kept as a local copy on purpose; shared pop-up
// templates are a planned refactor.
const AUTO_DISMISS_MS = 8000
const lastExport = ref<ExportMetadata | null>(null)
let dismissTimer: ReturnType<typeof setTimeout> | null = null

const confirmation = computed(() => {
  if (!lastExport.value) return null
  const when = parseAmsterdamTime(lastExport.value.exportedAt).toLocaleString('nl-NL', {
    dateStyle: 'short',
    timeStyle: 'short',
  })
  return `Koppelingsset geëxporteerd: versie ${lastExport.value.exportVersion} · ${when}`
})

function showConfirmation(metadata: ExportMetadata) {
  lastExport.value = metadata
  if (dismissTimer) clearTimeout(dismissTimer)
  dismissTimer = setTimeout(dismissConfirmation, AUTO_DISMISS_MS)
}

function dismissConfirmation() {
  if (dismissTimer) clearTimeout(dismissTimer)
  dismissTimer = null
  lastExport.value = null
}

onBeforeUnmount(() => {
  if (dismissTimer) clearTimeout(dismissTimer)
})

// Non-empty while the user is asked whether to export an incomplete set.
const incompleteObjects = ref<IncompleteObject[]>([])

function handleExport() {
  incompleteObjects.value = findIncompleteObjects(props.targetSchema, mappingsStore.mappings)
  if (incompleteObjects.value.length === 0) runExport()
}

function confirmIncompleteExport() {
  incompleteObjects.value = []
  runExport()
}

function runExport() {
  const payload = exportMappingSet(
    { schema: props.sourceSchema, rawSpec: props.sourceSpec },
    { schema: props.targetSchema, specs: props.targetSpecs },
  )
  const date = new Date().toISOString().slice(0, 10)
  downloadAsJson(payload, `koppelingsset-${date}.json`)
  showConfirmation(payload.metadata)
}
</script>

<template>
  <div class="relative">
    <button
      :disabled="!canExport"
      class="px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-lg shadow-lg hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none"
      :title="!canExport ? 'Laad eerst een bron- en doelschema' : undefined"
      @click="handleExport"
    >
      Exporteer koppelingsset
    </button>
    <div
      v-if="incompleteObjects.length > 0"
      class="fixed inset-0 flex items-center justify-center bg-black/20 z-50"
      data-testid="incomplete-export-overlay"
    >
      <div class="bg-white rounded-lg shadow-lg max-w-lg w-full mx-4">
        <IncompleteExportDialog
          :objects="incompleteObjects"
          :show-spec="targetSchema.specs.length > 1"
          @close="incompleteObjects = []"
          @confirm="confirmIncompleteExport"
        />
      </div>
    </div>
    <!-- Beside the button that triggered it; above it would cover the import button. -->
    <div
      v-if="confirmation"
      class="absolute right-full bottom-0 mr-2 z-50 whitespace-nowrap text-sm bg-emerald-50 border border-emerald-200 text-emerald-700 px-4 py-2 rounded-lg shadow-lg flex items-center gap-3"
      role="status"
      data-testid="export-toast"
    >
      <span>✓ {{ confirmation }}</span>
      <button
        type="button"
        class="text-emerald-500 hover:text-emerald-700 font-bold leading-none"
        aria-label="Sluiten"
        data-testid="export-toast-dismiss"
        @click="dismissConfirmation"
      >
        ×
      </button>
    </div>
  </div>
</template>
