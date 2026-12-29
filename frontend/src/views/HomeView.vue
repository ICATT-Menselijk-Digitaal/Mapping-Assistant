<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import MappingCanvas from '@/components/canvas/MappingCanvas.vue'
import MappingOverview from '@/components/canvas/MappingOverview.vue'
import CouplingDetailPanel from '@/components/canvas/CouplingDetailPanel.vue'
import ExportButton from '@/components/ExportButton.vue'
import ImportButton from '@/components/ImportButton.vue'
import ConfirmImportDialog from '@/components/ConfirmImportDialog.vue'
import ResizableSplit from '@/components/ResizableSplit.vue'
import { hasLoadError, loadAll } from '@/api/resources'
import { getRegistry } from '@/api/resource'
import {
  isStorageAvailable,
  getStorageInfo,
  requestPersistentStorage,
  type StorageInfo,
} from '@/api/localBackend'
import { useSourceSchema } from '@/composables/useSourceSchema'
import { useTargetSpecs } from '@/composables/useTargetSpecs'
import { useMappings } from '@/composables/useMappings'
import { useImport } from '@/composables/useImport'
import { usePanelWidth } from '@/composables/usePanelWidth'
import { usePanelDetach } from '@/composables/usePanelDetach'
import { usePanelSync, getMainWindowSessionId } from '@/composables/usePanelSync'

const source = useSourceSchema()
const target = useTargetSpecs()
const {
  displayedSchema: sourceDisplayedSchema,
  rawSpec: sourceSpec,
  error: sourceError,
  loadFromFile: loadSourceFromFile,
  loadFromUrl: loadSourceFromUrl,
  remove: removeSource,
} = source
const {
  displayedSchema: targetDisplayedSchema,
  specs: targetSpecs,
  error: targetError,
  loadFromFile: loadTargetFromFile,
  loadFromUrl: loadTargetFromUrl,
  removeSpec: removeTargetSpec,
} = target
// Each spec's own name is on its section header in the panel.
const targetLabel = computed(() => (targetSpecs.value.length > 1 ? "Doelschema's" : 'Doelschema'))
const mappingsStore = useMappings()
const {
  importMappingSet,
  error: importError,
  warnings: importWarnings,
  clearError: clearImportError,
  clearWarnings: clearImportWarnings,
} = useImport()

const panelDetach = usePanelDetach()
const panelSync = usePanelSync()
const panelSessionId = getMainWindowSessionId()
// Before the first render, so a reload while detached doesn't flash the panel.
panelDetach.restoreDetachedState()

const { koppelingenWidthPct, setKoppelingenWidthPct, persistKoppelingenWidthPct } = usePanelWidth()
const STORAGE_WARN_THRESHOLD = 0.8

const storageUnavailable = ref(false)
const storageInfo = ref<StorageInfo | null>(null)
const storageNearlyFull = computed(() => (storageInfo.value?.ratio ?? 0) >= STORAGE_WARN_THRESHOLD)
const storageLoadError = computed(() => !storageUnavailable.value && hasLoadError())
const storageWriteError = computed(() => getRegistry().some((r) => r.error.value))

// Feature #154: ConnectionLines.vue already recalculates on this event
// (used today for collapse/expand); reusing it here means a resize-drag
// needs no new listener wired into that file.
function notifySchemaPanelResized(): void {
  window.dispatchEvent(new Event('schema-panel-toggle'))
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

onMounted(async () => {
  // Not awaited: some browsers ask the user for permission first.
  void requestPersistentStorage()
  storageUnavailable.value = !(await isStorageAvailable())
  await loadAll()
  storageInfo.value = await getStorageInfo()
  panelSync.init({ sessionId: panelSessionId, role: 'main' })
})

onUnmounted(() => {
  panelSync.destroy()
})

async function onSourceFileSelected(file: File) {
  await loadSourceFromFile(file)
}
async function onSourceUrlEntered(url: string) {
  await loadSourceFromUrl(url)
}
async function onTargetFileSelected(file: File) {
  await loadTargetFromFile(file)
}
async function onTargetUrlEntered(url: string) {
  await loadTargetFromUrl(url)
}

// Importing replaces the whole workspace, so ask first when there is any work
// in it (including stored work that couldn't be read).
const pendingImportFile = ref<File | null>(null)
const hasWorkspaceData = computed(
  () =>
    mappingsStore.mappings.length > 0 ||
    source.schema.value.all().length > 0 ||
    targetSpecs.value.length > 0 ||
    hasLoadError(),
)

async function onImportFileSelected(file: File) {
  if (hasWorkspaceData.value) {
    pendingImportFile.value = file
    return
  }
  await importMappingSet(file, source, target)
}

async function confirmImport() {
  const file = pendingImportFile.value
  pendingImportFile.value = null
  if (file) await importMappingSet(file, source, target)
}

function cancelImport() {
  pendingImportFile.value = null
}
</script>

<template>
  <main class="flex h-full gap-4 p-4 bg-slate-100 overflow-hidden">
    <!-- Storage and schema error banners -->
    <div
      v-if="storageUnavailable"
      class="absolute top-4 left-1/2 -translate-x-1/2 z-50 bg-amber-50 border border-amber-200 text-amber-700 text-sm px-4 py-2 rounded-lg shadow"
      data-testid="storage-unavailable-banner"
    >
      Lokale opslag is niet beschikbaar. Wijzigingen worden niet bewaard na het sluiten van de
      browser.
    </div>
    <div
      v-if="storageLoadError"
      class="absolute top-4 left-1/2 -translate-x-1/2 z-50 bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2 rounded-lg shadow"
      role="alert"
      data-testid="storage-load-error-banner"
    >
      Je opgeslagen gegevens konden niet worden geladen. Herlaad de pagina om het opnieuw te
      proberen. Wijzigingen worden nu niet bewaard, zodat je opgeslagen gegevens niet worden
      overschreven.
    </div>
    <div
      v-if="storageWriteError"
      class="absolute top-4 left-1/2 -translate-x-1/2 z-50 bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2 rounded-lg shadow"
      data-testid="storage-write-error-banner"
    >
      Lokale opslag is vol. Wijzigingen worden niet bewaard. Verwijder browsergegevens of gebruik
      een andere browser.
    </div>
    <div
      v-if="storageNearlyFull && !storageWriteError"
      class="absolute top-4 left-1/2 -translate-x-1/2 z-50 bg-amber-50 border border-amber-200 text-amber-700 text-sm px-4 py-2 rounded-lg shadow"
      data-testid="storage-nearly-full-banner"
    >
      Lokale opslag raakt vol ({{ formatBytes(storageInfo!.usage) }} van
      {{ formatBytes(storageInfo!.quota) }} gebruikt). Overweeg browsergegevens te verwijderen om
      ruimte vrij te maken.
    </div>
    <div
      v-if="sourceError || targetError"
      class="absolute top-4 left-1/2 -translate-x-1/2 z-50 bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2 rounded-lg shadow"
      data-testid="schema-error"
    >
      {{ sourceError || targetError }}
    </div>

    <!-- Import confirmation: the import replaces the current work -->
    <div
      v-if="pendingImportFile"
      class="fixed inset-0 flex items-center justify-center bg-black/20 z-50"
      data-testid="import-confirm-overlay"
    >
      <div class="bg-white rounded-lg shadow-lg max-w-sm w-full mx-4">
        <ConfirmImportDialog
          :file-name="pendingImportFile.name"
          @close="cancelImport"
          @confirm="confirmImport"
        />
      </div>
    </div>

    <!-- Both panels present -->
    <ResizableSplit
      v-if="!panelDetach.koppelingenPanelDetached"
      class="flex-1 min-w-0 min-h-0"
      :right-width-pct="koppelingenWidthPct"
      :min-left-px="480"
      :min-right-px="280"
      @update:right-width-pct="setKoppelingenWidthPct"
      @resizing="notifySchemaPanelResized"
      @resize-end="persistKoppelingenWidthPct"
    >
      <template #left>
        <div class="flex flex-col h-full min-h-0 pr-2">
          <div class="flex-1 min-h-0">
            <MappingCanvas
              :source-schema="sourceDisplayedSchema"
              :target-schema="targetDisplayedSchema"
              source-label="Bronschema"
              :target-label="targetLabel"
              @source-file-selected="onSourceFileSelected"
              @source-url-entered="onSourceUrlEntered"
              @source-removed="removeSource"
              @target-file-selected="onTargetFileSelected"
              @target-url-entered="onTargetUrlEntered"
              @target-spec-removed="removeTargetSpec"
            />
          </div>
        </div>
      </template>
      <template #right>
        <div class="flex flex-col gap-2 h-full min-h-0 pl-2">
          <div
            v-if="panelDetach.koppelingenPanelPopupBlocked"
            class="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1"
            data-testid="koppelingen-panel-popup-blocked"
          >
            Pop-upvenster geblokkeerd. Sta pop-ups toe voor deze pagina en probeer opnieuw.
          </div>
          <CouplingDetailPanel
            v-if="mappingsStore.selectedMappingId !== null"
            :source-schema="sourceDisplayedSchema"
            :target-schema="targetDisplayedSchema"
            class="flex-1 min-h-0"
          />
          <MappingOverview
            v-else
            v-model:active-tab="panelDetach.activeTab"
            :source-schema="sourceDisplayedSchema"
            :target-schema="targetDisplayedSchema"
            class="flex-1 min-h-0"
            @detach="panelDetach.detachKoppelingenPanel(panelSessionId)"
          />
          <div class="shrink-0 flex flex-col items-end gap-2">
            <ImportButton
              :error="importError"
              :warnings="importWarnings"
              @file-selected="onImportFileSelected"
              @dismiss-error="clearImportError"
              @dismiss-warnings="clearImportWarnings"
            />
            <ExportButton
              :source-schema="sourceDisplayedSchema"
              :target-schema="targetDisplayedSchema"
              :source-spec="sourceSpec"
              :target-specs="targetSpecs"
            />
          </div>
        </div>
      </template>
    </ResizableSplit>

    <!-- Koppelingspaneel detached: schema canvas fills the full width -->
    <div v-else class="flex-1 flex flex-col gap-2 min-w-0 min-h-0">
      <div class="flex-1 min-h-0">
        <MappingCanvas
          :source-schema="sourceDisplayedSchema"
          :target-schema="targetDisplayedSchema"
          source-label="Bronschema"
          :target-label="targetLabel"
          @source-file-selected="onSourceFileSelected"
          @source-url-entered="onSourceUrlEntered"
          @source-removed="removeSource"
          @target-file-selected="onTargetFileSelected"
          @target-url-entered="onTargetUrlEntered"
          @target-spec-removed="removeTargetSpec"
        />
      </div>
      <div class="shrink-0 flex flex-col items-end gap-2">
        <ImportButton
          :error="importError"
          :warnings="importWarnings"
          @file-selected="onImportFileSelected"
          @dismiss-error="clearImportError"
          @dismiss-warnings="clearImportWarnings"
        />
        <ExportButton
          :source-schema="sourceDisplayedSchema"
          :target-schema="targetDisplayedSchema"
          :source-spec="sourceSpec"
          :target-specs="targetSpecs"
        />
      </div>
    </div>
  </main>
</template>
