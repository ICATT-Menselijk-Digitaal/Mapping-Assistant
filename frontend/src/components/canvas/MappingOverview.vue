<script setup lang="ts">
import { computed, ref, watch, nextTick } from 'vue'
import type { Schema } from '@/domain/schema'
import { specOfField, targetPathOf } from '@/domain/targetSpecs'
import { useMappings } from '@/composables/useMappings'
import { storeToRefs } from 'pinia'
import AISuggestionPanel from './AISuggestionPanel.vue'
import FieldPath from './FieldPath.vue'
import SpecBadge from './SpecBadge.vue'
import SpecFilter from './SpecFilter.vue'
import { useAISuggestions } from '@/composables/useAISuggestions'
import {
  analyze,
  isResolved,
  ALTERNATIVE_STORAGE_REQUIRED_ANALYSIS,
  DEFAULT_VALUE_REQUIRED_ANALYSIS,
} from '@/domain/coupling'
import { alternativeStorageName } from '@/domain/mappingOps'
import { ALTERNATIVE_STORAGE_BADGE, fieldTypeBadge } from '@/utils/fieldTypeBadge'
import { formatRelativeTime } from '@/utils/formatRelativeTime'

const props = defineProps<{
  sourceSchema: Schema
  targetSchema: Schema
  activeTab?: 'koppelingen' | 'ai'
  detachLabel?: string
}>()

const emit = defineEmits<{
  FieldMappingRemoved: [payload: { sourceFieldId: string | null; targetFieldId: string | null }]
  'update:activeTab': ['koppelingen' | 'ai']
  detach: []
}>()

const store = useMappings()
const { selectedMappingId, selectionNonce } = storeToRefs(store)
const aiStore = useAISuggestions()
const pendingDeleteId = ref<string | null>(null)
const searchQuery = ref('')
const filterStatus = ref<'all' | 'actionRequired'>('all')
const filterComment = ref(false)
const selectedSpecIds = ref<readonly string[]>([])
// With one target spec there is nothing to tell apart: no badges, no filter.
const hasMultipleSpecs = computed(() => props.targetSchema.specs.length > 1)
// Ignores specs that were removed while they were selected.
const activeSpecIds = computed(() =>
  hasMultipleSpecs.value
    ? selectedSpecIds.value.filter((id) => props.targetSchema.specs.some((s) => s.id === id))
    : [],
)
const currentTab = computed(() => props.activeTab ?? 'koppelingen')
const rowRefs = ref<Map<string, HTMLElement>>(new Map())

function setRowRef(id: string, el: HTMLElement | null) {
  if (el) rowRefs.value.set(id, el)
  else rowRefs.value.delete(id)
}

// Watches selectionNonce rather than selectedMappingId directly, so
// reselecting the currently selected mapping still scrolls the row into view.
watch(selectionNonce, async () => {
  const id = selectedMappingId.value
  if (!id) return
  await nextTick()
  rowRefs.value.get(id)?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' })
})

const rows = computed(() =>
  store.mappingsWithStatus(props.sourceSchema, props.targetSchema).map((m) => {
    const source = m.sourceFieldId ? props.sourceSchema.byId(m.sourceFieldId) : undefined
    const target = m.targetFieldId ? props.targetSchema.byId(m.targetFieldId) : undefined
    const orphaned = m.orphaned === true
    const isDefaultValueCoupling = m.sourceFieldId === null
    // Feature #194: a source going to alternative storage instead of a target.
    const isAlternativeStorageCoupling = m.sourceFieldId !== null && m.targetFieldId === null
    const analysis = isDefaultValueCoupling
      ? DEFAULT_VALUE_REQUIRED_ANALYSIS
      : isAlternativeStorageCoupling
        ? ALTERNATIVE_STORAGE_REQUIRED_ANALYSIS
        : source && target
          ? analyze(source, target)
          : null
    return {
      id: m.id,
      sourceFieldId: m.sourceFieldId,
      targetFieldId: m.targetFieldId,
      validationStatus: m.validationStatus,
      orphaned,
      isDefaultValueCoupling,
      isAlternativeStorageCoupling,
      alternativeStorage: alternativeStorageName(m),
      missingSource: orphaned && !source && !isDefaultValueCoupling,
      missingTarget: orphaned && !target && !isAlternativeStorageCoupling,
      source,
      target,
      targetPath: m.targetFieldId ? targetPathOf(props.targetSchema, m.targetFieldId) : null,
      spec: hasMultipleSpecs.value ? specOfField(props.targetSchema, m.targetFieldId) : undefined,
      isComplete: analysis ? isResolved(analysis, m) : false,
      hasComment: m.comment !== undefined,
      comment: m.comment,
      commentedAt: m.commentedAt,
    }
  }),
)

const commentCount = computed(() => rows.value.filter((r) => r.hasComment).length)

function statusIcon(row: { validationStatus: string; isComplete: boolean }): {
  text: string
  symbol: string
} {
  if (row.validationStatus === 'incompatible') return { text: 'text-red-500', symbol: '✕' }
  if (row.validationStatus === 'constrained' && !row.isComplete)
    return { text: 'text-amber-600', symbol: '!' }
  return { text: 'text-emerald-600', symbol: '✓' }
}

function requiresAction(row: { validationStatus: string; isComplete: boolean }): boolean {
  return (
    row.validationStatus === 'incompatible' ||
    (row.validationStatus === 'constrained' && !row.isComplete)
  )
}

const filteredRows = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  const status = filterStatus.value
  return rows.value.filter((r) => {
    if (status === 'actionRequired' && !requiresAction(r)) return false
    if (filterComment.value && !r.hasComment) return false
    // A coupling without a target field (alternative storage) is in no spec.
    if (activeSpecIds.value.length > 0 && !(r.spec && activeSpecIds.value.includes(r.spec.id)))
      return false
    if (!q) return true
    return (
      (r.source?.path ?? r.sourceFieldId ?? '').toLowerCase().includes(q) ||
      (r.targetPath ?? '').toLowerCase().includes(q) ||
      (r.alternativeStorage ?? '').toLowerCase().includes(q)
    )
  })
})

const pendingDeleteRow = computed(() =>
  pendingDeleteId.value ? (rows.value.find((r) => r.id === pendingDeleteId.value) ?? null) : null,
)

function requestDelete(mappingId: string) {
  pendingDeleteId.value = mappingId
}

function confirmDelete() {
  if (!pendingDeleteRow.value) return
  const { sourceFieldId, targetFieldId } = pendingDeleteRow.value
  store.removeMapping(pendingDeleteRow.value.id)
  emit('FieldMappingRemoved', { sourceFieldId, targetFieldId })
  pendingDeleteId.value = null
}

function cancelDelete() {
  pendingDeleteId.value = null
}
</script>

<template>
  <div class="flex flex-col bg-white border border-slate-200 rounded-sm overflow-hidden">
    <!-- Tab header -->
    <div class="border-b border-slate-200 flex items-stretch" data-testid="tab-header">
      <button
        :class="[
          'px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors flex items-center gap-1.5',
          currentTab === 'koppelingen'
            ? 'border-indigo-600 text-indigo-700'
            : 'border-transparent text-slate-500 hover:text-slate-700',
        ]"
        data-testid="tab-koppelingen"
        @click="emit('update:activeTab', 'koppelingen')"
      >
        Koppelingen
        <span
          class="text-[11px] px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-500 font-semibold"
        >
          {{ store.mappings.length }}
        </span>
      </button>
      <button
        :class="[
          'px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors flex items-center gap-1.5',
          currentTab === 'ai'
            ? 'border-indigo-600 text-indigo-700'
            : 'border-transparent text-slate-500 hover:text-slate-700',
        ]"
        data-testid="tab-ai"
        @click="emit('update:activeTab', 'ai')"
      >
        AI Suggesties
        <span
          v-if="aiStore.suggestions.length > 0"
          class="text-[11px] px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-600 font-semibold"
          >{{ aiStore.suggestions.length }}</span
        >
      </button>
      <button
        class="ml-auto flex items-center gap-1 px-3 py-2.5 text-xs text-slate-400 hover:text-slate-600 border-b-2 border-transparent transition-colors"
        title="Koppelingspaneel loskoppelen naar apart venster"
        data-testid="detach-koppelingen-panel"
        @click="emit('detach')"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 20 20"
          fill="currentColor"
          class="w-3.5 h-3.5"
          aria-hidden="true"
        >
          <path
            fill-rule="evenodd"
            d="M4.25 5.5a.75.75 0 00-.75.75v8.5c0 .414.336.75.75.75h8.5a.75.75 0 00.75-.75v-4a.75.75 0 011.5 0v4A2.25 2.25 0 0110.75 17h-8.5A2.25 2.25 0 012 14.75v-8.5A2.25 2.25 0 014.25 4h5a.75.75 0 010 1.5h-5z"
            clip-rule="evenodd"
          />
          <path
            fill-rule="evenodd"
            d="M6.194 12.753a.75.75 0 001.06.053L16.5 4.44v2.81a.75.75 0 001.5 0v-4.5a.75.75 0 00-.75-.75h-4.5a.75.75 0 000 1.5h2.553l-9.056 8.194a.75.75 0 00-.053 1.06z"
            clip-rule="evenodd"
          />
        </svg>
        {{ props.detachLabel ?? 'Loskoppelen' }}
      </button>
    </div>

    <!-- Search input + status filter (koppelingen tab only, when rows exist) -->
    <div
      v-if="currentTab === 'koppelingen' && rows.length > 0"
      class="px-3 py-2 border-b border-slate-100 flex flex-col gap-2"
    >
      <input
        v-model="searchQuery"
        type="text"
        placeholder="Zoek op veldnaam…"
        class="w-full text-xs border border-slate-200 rounded px-2 py-1.5 focus:outline-none focus:border-indigo-400"
        data-testid="search-input"
      />
      <div role="group" class="flex gap-1">
        <button
          :class="[
            'flex-1 text-[11px] px-2 py-1 rounded border transition-colors',
            filterStatus === 'all'
              ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
              : 'bg-white text-slate-500 border-slate-200 hover:text-slate-700',
          ]"
          data-testid="filter-all"
          @click="filterStatus = 'all'"
        >
          Alle
        </button>
        <button
          :class="[
            'flex-1 text-[11px] px-2 py-1 rounded border transition-colors',
            filterStatus === 'actionRequired'
              ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
              : 'bg-white text-slate-500 border-slate-200 hover:text-slate-700',
          ]"
          data-testid="filter-action-required"
          @click="filterStatus = 'actionRequired'"
        >
          Actie vereist
        </button>
        <button
          :class="[
            'flex-1 text-[11px] px-2 py-1 rounded border transition-colors',
            filterComment
              ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
              : 'bg-white text-slate-500 border-slate-200 hover:text-slate-700',
          ]"
          data-testid="filter-comment"
          @click="filterComment = !filterComment"
        >
          Met opmerking · {{ commentCount }}
        </button>
      </div>
      <SpecFilter
        v-if="hasMultipleSpecs"
        :model-value="activeSpecIds"
        :specs="targetSchema.specs"
        @update:model-value="selectedSpecIds = $event"
      />
    </div>

    <!-- AI Suggesties tab -->
    <AISuggestionPanel
      v-if="currentTab === 'ai'"
      :source-schema="props.sourceSchema"
      :target-schema="props.targetSchema"
      class="flex-1 flex flex-col overflow-hidden"
    />

    <!-- Koppelingen tab: empty state (no mappings at all) -->
    <div
      v-else-if="rows.length === 0"
      class="flex-1 flex flex-col items-center justify-center py-10 px-6 text-center text-slate-400 text-sm"
      data-testid="empty-state"
    >
      <p>Nog geen koppelingen aangemaakt.</p>
      <p class="mt-1">Selecteer een bronveld en een doelveld om te beginnen.</p>
    </div>

    <!-- Koppelingen tab: no-results state (search + filter matches nothing) -->
    <div
      v-else-if="filteredRows.length === 0"
      class="flex-1 flex flex-col items-center justify-center py-10 px-6 text-center text-slate-400 text-sm"
      data-testid="no-results"
    >
      <p v-if="searchQuery">Geen koppelingen gevonden voor '{{ searchQuery }}'.</p>
      <p v-else-if="activeSpecIds.length > 0">Geen koppelingen gevonden met deze filters.</p>
      <p v-else>Geen koppelingen die actie vereisen.</p>
    </div>

    <!-- Koppelingen tab: mapping rows -->
    <div v-else class="flex-1 overflow-y-auto divide-y divide-slate-100">
      <div
        v-for="row in filteredRows"
        :key="row.id"
        :ref="(el) => setRowRef(row.id, el as HTMLElement | null)"
        :class="[
          'flex flex-col gap-1 px-3 py-2 text-sm cursor-pointer hover:bg-slate-50',
          row.orphaned ? 'bg-amber-50/40' : { 'bg-indigo-50': row.id === selectedMappingId },
          { 'ring-2 ring-inset ring-indigo-400': row.orphaned && row.id === selectedMappingId },
        ]"
        data-testid="mapping-row"
        @click.stop="store.selectMapping(row.id)"
      >
        <div class="flex items-center gap-2">
          <!-- Validation status icon -->
          <span
            :class="['shrink-0 text-[11px] font-bold w-4 text-center', statusIcon(row).text]"
            data-testid="validation-status"
            >{{ statusIcon(row).symbol }}</span
          >

          <!-- Orphaned mapping indicator -->
          <span
            v-if="row.orphaned"
            class="shrink-0 text-amber-600 text-[13px] leading-none"
            data-testid="orphan-indicator"
            title="Verweesde koppeling: verwijst naar een niet-bestaand veld"
            aria-label="Verweesde koppeling"
            >⚠</span
          >

          <!-- Source field -->
          <div class="flex-1 min-w-0 flex items-center gap-1.5">
            <span
              class="font-mono text-slate-800 text-[13px] flex-1 min-w-0 break-words hyphens-none"
            >
              <FieldPath
                v-if="row.source"
                :path="row.source.path"
                :highlight-query="searchQuery || undefined"
              />
              <template v-else-if="row.isDefaultValueCoupling">—</template>
              <template v-else>{{ row.sourceFieldId }}</template>
            </span>
            <span
              v-if="row.source"
              :class="[
                'shrink-0 text-[11px] leading-none px-1.5 py-0.5 rounded font-medium',
                fieldTypeBadge(row.source.dataType).bg,
                fieldTypeBadge(row.source.dataType).text,
              ]"
              >{{ fieldTypeBadge(row.source.dataType).label }}</span
            >
          </div>

          <!-- Arrow -->
          <span class="text-slate-300 shrink-0">→</span>

          <!-- Target field -->
          <div class="flex-1 min-w-0 flex items-center gap-1.5">
            <span
              class="font-mono text-slate-800 text-[13px] flex-1 min-w-0 break-words hyphens-none"
            >
              <FieldPath
                v-if="row.target"
                :path="row.target.path"
                :highlight-query="searchQuery || undefined"
              />
              <span
                v-else-if="row.isAlternativeStorageCoupling && row.alternativeStorage"
                :class="[
                  'inline-block max-w-full truncate font-sans text-[11px] leading-none px-1.5 py-0.5 rounded font-medium align-middle',
                  ALTERNATIVE_STORAGE_BADGE.bg,
                  ALTERNATIVE_STORAGE_BADGE.text,
                ]"
                :title="`Alternatieve opslag: ${row.alternativeStorage}`"
                data-testid="alternative-storage-pill"
                >{{ row.alternativeStorage }}</span
              >
              <span
                v-else-if="row.isAlternativeStorageCoupling"
                data-testid="alternative-storage-missing"
                >—
                <span
                  class="font-sans text-amber-600"
                  title="Alternatieve opslag vereist"
                  aria-label="Alternatieve opslag vereist"
                  data-testid="alternative-storage-warning"
                  >⚠</span
                ></span
              >
              <template v-else>{{ row.targetPath }}</template>
              <span v-if="row.spec" class="flex mt-0.5"><SpecBadge :spec="row.spec" /></span>
            </span>
            <span
              v-if="row.target"
              :class="[
                'shrink-0 text-[11px] leading-none px-1.5 py-0.5 rounded font-medium',
                fieldTypeBadge(row.target.dataType).bg,
                fieldTypeBadge(row.target.dataType).text,
              ]"
              >{{ fieldTypeBadge(row.target.dataType).label }}</span
            >
          </div>

          <!-- Comment indicator + hover preview — the wrapper always reserves
          its width so the type badges and remove button line up across rows
          whether or not a given row has a comment. -->
          <span class="group/comment relative shrink-0 w-4 h-4 flex items-center justify-center">
            <template v-if="row.hasComment">
              <svg
                class="w-3.5 h-3.5 text-slate-500"
                data-testid="comment-indicator"
                title="Heeft een opmerking"
                aria-label="Heeft een opmerking"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path
                  d="M7 3 L17 3 A4 4 0 0 1 21 7 L21 13 A4 4 0 0 1 17 17 L7 17 L3 21 L3 7 A4 4 0 0 1 7 3 Z"
                />
              </svg>
              <div
                class="hidden group-hover/comment:block absolute right-0 top-full mt-1 z-10 w-56 bg-white border border-slate-200 rounded shadow-md px-2.5 py-2 text-left"
                data-testid="comment-preview"
              >
                <p class="text-xs text-slate-700 break-words line-clamp-3">{{ row.comment }}</p>
                <p class="text-[10px] text-slate-400 mt-1">
                  {{ formatRelativeTime(row.commentedAt!) }}
                </p>
              </div>
            </template>
          </span>

          <!-- Remove button -->
          <button
            class="shrink-0 text-slate-300 hover:text-red-500 transition-colors font-bold px-1 leading-none"
            data-testid="remove-mapping"
            aria-label="Verwijder koppeling"
            @click.stop="requestDelete(row.id)"
          >
            ×
          </button>
        </div>

        <!-- Orphan details: list each missing field -->
        <div
          v-if="row.orphaned"
          class="pl-6 text-[11px] text-amber-700 space-y-0.5"
          data-testid="orphan-details"
        >
          <div v-if="row.missingSource" data-testid="orphan-missing-source">
            Bronveld niet gevonden: <span class="font-mono">{{ row.sourceFieldId }}</span>
          </div>
          <div v-if="row.missingTarget" data-testid="orphan-missing-target">
            Doelveld niet gevonden: <span class="font-mono">{{ row.targetPath }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- Delete confirmation overlay -->
    <div
      v-if="pendingDeleteRow"
      class="fixed inset-0 flex items-center justify-center bg-black/20 z-50"
      data-testid="delete-confirmation"
    >
      <div class="bg-white rounded-lg shadow-lg px-6 py-5 max-w-xs w-full mx-4">
        <div class="text-sm text-slate-700 mb-4 space-y-1">
          <p>Verwijder koppeling van</p>
          <p class="font-mono font-semibold text-slate-900 break-words hyphens-none">
            <FieldPath v-if="pendingDeleteRow.source" :path="pendingDeleteRow.source.path" />
            <template v-else-if="pendingDeleteRow.isDefaultValueCoupling">—</template>
            <template v-else>{{ pendingDeleteRow.sourceFieldId }}</template>
          </p>
          <p>naar</p>
          <p class="font-mono font-semibold text-slate-900 break-words hyphens-none">
            <FieldPath v-if="pendingDeleteRow.target" :path="pendingDeleteRow.target.path" />
            <template v-else-if="pendingDeleteRow.isAlternativeStorageCoupling">
              Alternatieve opslag: {{ pendingDeleteRow.alternativeStorage ?? '—' }}
            </template>
            <template v-else>{{ pendingDeleteRow.targetPath }}</template>
          </p>
          <SpecBadge v-if="pendingDeleteRow.spec" :spec="pendingDeleteRow.spec" />
        </div>
        <div class="flex justify-end gap-2">
          <button
            class="px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 rounded"
            @click="cancelDelete"
          >
            Annuleren
          </button>
          <button
            class="px-3 py-1.5 text-sm text-white bg-red-500 hover:bg-red-600 rounded"
            data-testid="confirm-delete"
            @click="confirmDelete"
          >
            Verwijderen
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
