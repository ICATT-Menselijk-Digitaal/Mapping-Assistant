<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { Schema } from '@/domain/schema'
import { specOfField } from '@/domain/targetSpecs'
import { useMappings } from '@/composables/useMappings'
import {
  analyze,
  canSolveAutomatically,
  claimMismatches,
  expressionLabel,
  expressionRules,
  isMismatchResolved,
  isResolved,
  ALTERNATIVE_STORAGE_REQUIRED_ANALYSIS,
  DEFAULT_VALUE_REQUIRED_ANALYSIS,
  MISMATCH_LABELS,
  resolvedMismatches,
} from '@/domain/coupling'
import { dataTypeLabel } from '@/utils/fieldTypeBadge'
import { formatRelativeTime } from '@/utils/formatRelativeTime'
import { parseAmsterdamTime } from '@/utils/amsterdamTime'
import { alternativeStorageName, MAX_COMMENT_LENGTH } from '@/domain/mappingOps'
import { jsonataPath } from '@/utils/jsonataExpression'
import type { SchemaField } from '@/types'
import type { MismatchType } from '@/types/mapping'
import TransformationRuleList from './TransformationRuleList.vue'
import MismatchCard from './MismatchCard.vue'
import SolveStep from './SolveStep.vue'
import AiRuleStep from './AiRuleStep.vue'
import ExpressionEditor from './ExpressionEditor.vue'
import TruncationDialog from './TruncationDialog.vue'
import DefaultValueDialog from './DefaultValueDialog.vue'
import CastConfirmDialog from './CastConfirmDialog.vue'
import AlternativeStorageDialog from './AlternativeStorageDialog.vue'
import FieldPath from './FieldPath.vue'
import SpecBadge from './SpecBadge.vue'

const props = defineProps<{
  sourceSchema: Schema
  targetSchema: Schema
}>()

const store = useMappings()

const selectedMapping = computed(() =>
  store.selectedMappingId
    ? (store.mappings.find((m) => m.id === store.selectedMappingId) ?? null)
    : null,
)

// null means a source-less ("default-value") coupling by design — distinct
// from an orphaned mapping, where sourceFieldId is a string that no longer
// resolves against the schema.
const isDefaultValueCoupling = computed(() => selectedMapping.value?.sourceFieldId === null)

const sourceField = computed(() =>
  selectedMapping.value?.sourceFieldId
    ? (props.sourceSchema.byId(selectedMapping.value.sourceFieldId) ?? null)
    : null,
)

// The mirror image (Feature #194): null targetFieldId means a target-less
// ("alternative-storage") coupling by design, not an orphaned target.
const isAlternativeStorageCoupling = computed(
  () => !!selectedMapping.value?.sourceFieldId && selectedMapping.value.targetFieldId === null,
)

const alternativeStorage = computed(() =>
  selectedMapping.value ? alternativeStorageName(selectedMapping.value) : undefined,
)

const targetField = computed(() =>
  selectedMapping.value?.targetFieldId
    ? (props.targetSchema.byId(selectedMapping.value.targetFieldId) ?? null)
    : null,
)

const targetSpec = computed(() =>
  specOfField(props.targetSchema, selectedMapping.value?.targetFieldId ?? null),
)

// Both sides are accounted for: each one is either a resolved field or
// missing by design (a default-value or alternative-storage coupling).
const hasBothSides = computed(
  () =>
    !!(sourceField.value || isDefaultValueCoupling.value) &&
    !!(targetField.value || isAlternativeStorageCoupling.value),
)

const analysis = computed(() => {
  if (isDefaultValueCoupling.value) return DEFAULT_VALUE_REQUIRED_ANALYSIS
  if (isAlternativeStorageCoupling.value) return ALTERNATIVE_STORAGE_REQUIRED_ANALYSIS
  return sourceField.value && targetField.value
    ? analyze(sourceField.value, targetField.value)
    : null
})

const validationStatus = computed(() => analysis.value?.status ?? null)

// Same completeness check the Koppelingspaneel row uses, so the badge turns
// green exactly when the row's status icon does.
const isAnalysisResolved = computed(() =>
  analysis.value && selectedMapping.value
    ? isResolved(analysis.value, selectedMapping.value)
    : false,
)

const incompatibilityReason = computed(() =>
  sourceField.value && targetField.value && analysis.value?.status === 'incompatible'
    ? `Een ${dataTypeLabel(sourceField.value.dataType)} kan niet worden omgezet naar een ${dataTypeLabel(targetField.value.dataType)}.`
    : null,
)

const detectedMismatches = computed((): MismatchType[] => analysis.value?.mismatches ?? [])

function isMismatchResolvedForMapping(type: MismatchType): boolean {
  return selectedMapping.value ? isMismatchResolved(type, selectedMapping.value) : false
}

function isMismatchManuallyResolvedForMapping(type: MismatchType): boolean {
  return selectedMapping.value?.manuallyResolvedMismatches?.includes(type) ?? false
}

function isMismatchSolvable(type: MismatchType): boolean {
  return (
    !!selectedMapping.value &&
    canSolveAutomatically(type, sourceField.value, targetField.value, selectedMapping.value)
  )
}

const openMismatches = computed(() =>
  detectedMismatches.value.filter(
    (type) => !isMismatchResolvedForMapping(type) && !isMismatchManuallyResolvedForMapping(type),
  ),
)

const rules = computed(() => (selectedMapping.value ? expressionRules(selectedMapping.value) : []))
// Only possible on a coupling from before the one-expression rule. The steps
// all work on the one expression, so they wait until the user has picked it.
const mustPickRule = computed(() => rules.value.length > 1)
const currentRule = computed(() => (mustPickRule.value ? undefined : rules.value[0]))

// What the expression can be said to solve. Not missing-target: that needs a
// storage name, which an expression doesn't give.
const claimableMismatches = computed(() =>
  detectedMismatches.value.filter(
    (type) => type !== 'missing-target' && !isMismatchManuallyResolvedForMapping(type),
  ),
)

function fieldSummary(field: SchemaField): string {
  const parts = [dataTypeLabel(field.dataType, field.dateNotation)]
  if (field.dataType === 'string' && field.maxLength) parts.push(`max. ${field.maxLength} tekens`)
  parts.push(field.required ? 'verplicht' : 'optioneel')
  if (field.enumValues) parts.push(`vaste waarden: ${field.enumValues.join(', ')}`)
  return parts.join(', ')
}

const sourceReference = computed(() =>
  sourceField.value ? jsonataPath(sourceField.value.path) : undefined,
)

// Steps 2 and 3 start collapsed. Step 2 opens by itself when step 1 can't
// solve an open problem, as that is then where to go next.
const isAiStepOpen = ref(false)
const isManualStepOpen = ref(false)
const manualResets = ref(0)
// Starts over with the current expression whenever that changes, so a stale
// draft can't overwrite it.
const manualEditorKey = computed(() => `${currentRule.value?.id}:${manualResets.value}`)
const manualStep = ref<HTMLElement | null>(null)

async function editRule() {
  isManualStepOpen.value = true
  await nextTick()
  manualStep.value?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
}

function closeManualEditor() {
  isManualStepOpen.value = false
  manualResets.value++
}

function saveExpression({
  expression,
  resolves,
}: {
  expression: string
  resolves: MismatchType[]
}) {
  if (!selectedMapping.value) return
  // The label, explanation and dialog input describe the old expression, so
  // they only stay when just the ticked problems changed.
  const base =
    currentRule.value?.expression === expression
      ? currentRule.value
      : { expression, label: expressionLabel(expression), source: 'manual' as const }
  store.setTransformationRule(selectedMapping.value.id, { ...base, ...claimMismatches(resolves) })
  closeManualEditor()
}

const activeDialog = ref<MismatchType | null>(null)

function openDialog(type: MismatchType) {
  activeDialog.value = type
}

function closeDialog() {
  activeDialog.value = null
}

const isEditingComment = ref(false)
const commentDraft = ref('')
const commentMenuOpen = ref(false)
const isConfirmingCommentRemoval = ref(false)

// Reset any in-progress comment edit or open mismatch dialog when another
// Koppeling is selected, so leftover draft input from one mapping never leaks
// into another. Watches the id: every edit to the same Koppeling gives a new
// object, and must not wipe what is being typed elsewhere in the panel.
watch(
  () => selectedMapping.value?.id,
  () => {
    activeDialog.value = null
    isEditingComment.value = false
    commentMenuOpen.value = false
    commentDraft.value = ''
    isConfirmingCommentRemoval.value = false
    isManualStepOpen.value = false
    isAiStepOpen.value =
      targetField.value !== null && openMismatches.value.some((type) => !isMismatchSolvable(type))
  },
  { immediate: true },
)

function startAddComment() {
  commentDraft.value = ''
  isEditingComment.value = true
}

function startEditComment() {
  commentDraft.value = selectedMapping.value?.comment ?? ''
  commentMenuOpen.value = false
  isEditingComment.value = true
}

function cancelCommentEdit() {
  isEditingComment.value = false
  commentDraft.value = ''
}

// Blank/whitespace-only input is never saved as a comment — the Opslaan
// button is disabled for it (see template), so this only guards direct
// calls (e.g. a future keyboard shortcut) against the same inconsistent
// state: hasComment true but nothing to show or remove.
const canSaveComment = computed(() => commentDraft.value.trim().length > 0)

function saveComment() {
  if (!selectedMapping.value || !canSaveComment.value) return
  store.setComment(selectedMapping.value.id, commentDraft.value)
  isEditingComment.value = false
  commentDraft.value = ''
}

function requestRemoveComment() {
  commentMenuOpen.value = false
  isConfirmingCommentRemoval.value = true
}

function confirmRemoveComment() {
  if (!selectedMapping.value) return
  store.removeComment(selectedMapping.value.id)
  isConfirmingCommentRemoval.value = false
}

function cancelRemoveComment() {
  isConfirmingCommentRemoval.value = false
}
</script>

<template>
  <div
    v-if="selectedMapping"
    class="flex flex-col bg-white border border-slate-200 rounded-sm overflow-hidden h-full"
    data-testid="coupling-detail-panel"
  >
    <!-- Header -->
    <div class="px-4 py-2.5 border-b border-slate-200 flex items-center gap-2 shrink-0">
      <button
        type="button"
        class="-ml-1 px-1 text-lg leading-none text-slate-500 hover:text-slate-800 transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        data-testid="detail-close"
        aria-label="Terug naar het overzicht"
        title="Terug naar het overzicht"
        @click="store.selectMapping(null)"
      >
        ←
      </button>
      <span class="text-sm font-medium text-slate-700">Koppelingsdetail</span>
    </div>

    <!-- Scrollable body -->
    <div class="overflow-y-auto min-h-0 flex-1">
      <!-- The two fields -->
      <dl class="px-4 py-3">
        <div
          class="rounded border border-l-4 border-slate-200 border-l-[color:var(--color-source)] px-3 py-2"
          data-testid="detail-source-field"
        >
          <dt class="text-xs font-semibold text-[color:var(--color-source)]">Van: bronveld</dt>
          <dd v-if="sourceField">
            <span class="block font-mono text-sm text-slate-800 break-words hyphens-none">
              <FieldPath :path="sourceField.path" />
            </span>
            <span class="text-xs text-slate-500">{{ fieldSummary(sourceField) }}</span>
          </dd>
          <dd
            v-else-if="isDefaultValueCoupling"
            class="text-sm text-slate-500"
            data-testid="detail-source-dash"
          >
            —
          </dd>
          <dd v-else class="text-sm text-amber-700">Bronveld ontbreekt</dd>
        </div>
        <div class="py-0.5 pl-3 text-sm leading-5 text-slate-400" aria-hidden="true">↓</div>
        <div
          class="rounded border border-l-4 border-slate-200 border-l-[color:var(--color-destination)] px-3 py-2"
          data-testid="detail-target-field"
        >
          <dt
            class="flex items-center gap-2 text-xs font-semibold text-[color:var(--color-destination)]"
          >
            Naar: doelveld
            <SpecBadge v-if="targetSpec" :spec="targetSpec" />
          </dt>
          <dd v-if="targetField">
            <span class="block font-mono text-sm text-slate-800 break-words hyphens-none">
              <FieldPath :path="targetField.path" />
            </span>
            <span class="text-xs text-slate-500">{{ fieldSummary(targetField) }}</span>
          </dd>
          <dd v-else-if="isAlternativeStorageCoupling && alternativeStorage">
            <span
              class="block break-words text-sm text-slate-800"
              :title="`Alternatieve opslag: ${alternativeStorage}`"
              data-testid="detail-target-storage"
              >{{ alternativeStorage }}</span
            >
            <span class="text-xs text-slate-500">alternatieve opslag</span>
          </dd>
          <dd
            v-else-if="isAlternativeStorageCoupling"
            class="text-sm text-slate-500"
            data-testid="detail-target-dash"
          >
            —
          </dd>
          <dd v-else class="text-sm text-amber-700">Doelveld ontbreekt</dd>
        </div>
      </dl>

      <!-- Status: the only coloured block in the panel -->
      <div
        v-if="hasBothSides"
        class="mx-4 mb-3 rounded px-3 py-2 text-sm"
        :class="{
          'bg-emerald-50 text-emerald-800':
            (validationStatus === 'compatible' && !mustPickRule) ||
            (validationStatus === 'constrained' && isAnalysisResolved),
          'bg-amber-50 text-amber-800':
            validationStatus !== 'incompatible' && (mustPickRule || !isAnalysisResolved),
          'bg-red-50 text-red-800': validationStatus === 'incompatible',
        }"
        role="status"
        data-testid="detail-validation-section"
      >
        <template v-if="mustPickRule && validationStatus !== 'incompatible'">
          ⚠ Kies welke transformatieregel je wilt houden
        </template>
        <template v-else-if="validationStatus === 'compatible'">
          ✓ Koppeling is compatibel. Je hoeft niets te doen.
        </template>
        <template v-else-if="validationStatus === 'constrained' && isAnalysisResolved">
          ✓ Alle problemen opgelost
        </template>
        <template v-else-if="validationStatus === 'incompatible'">
          ✕ {{ incompatibilityReason }}
          <p class="mt-1 text-xs" data-testid="remap-note">
            Deze koppeling moet opnieuw worden gemaakt.
          </p>
        </template>
        <template v-else>
          ⚠ Transformatie vereist: nog {{ openMismatches.length }}
          {{ openMismatches.length === 1 ? 'probleem' : 'problemen' }} op te lossen
        </template>
      </div>

      <!-- The ways to solve it, in the preferred order -->
      <ol
        v-if="hasBothSides && !mustPickRule"
        :key="selectedMapping.id"
        class="mx-4 mb-4 list-none rounded border border-slate-200 px-3"
        aria-label="Stappen om de koppeling op te lossen"
      >
        <SolveStep
          :number="targetField ? 1 : undefined"
          title="Gedetecteerde problemen"
          :collapsible="false"
        >
          <div v-if="detectedMismatches.length > 0" class="space-y-1.5">
            <MismatchCard
              v-for="type in detectedMismatches"
              :key="type"
              :type="type"
              :resolved="isMismatchResolvedForMapping(type)"
              :manually-resolved="isMismatchManuallyResolvedForMapping(type)"
              :label="MISMATCH_LABELS[type]"
              :solvable="isMismatchSolvable(type)"
              :manually-resolvable="type !== 'missing-target'"
              :solving="activeDialog === type"
              @solve="openDialog(type)"
              @toggle-manual-resolution="
                store.toggleManualMismatchResolution(selectedMapping!.id, type)
              "
            >
              <div
                v-if="activeDialog === type"
                class="-mx-3 -mb-2 mt-2 border-t border-slate-200 bg-slate-50"
                data-testid="dialog-container"
              >
                <AlternativeStorageDialog
                  v-if="type === 'missing-target' && sourceField"
                  :mapping-id="selectedMapping.id"
                  :source-path="sourceField.path"
                  @close="closeDialog"
                />
                <DefaultValueDialog
                  v-else-if="(type === 'missing-source' || type === 'default') && targetField"
                  :mapping-id="selectedMapping.id"
                  :source-path="sourceField?.path"
                  :target-field="targetField"
                  @close="closeDialog"
                />
                <TruncationDialog
                  v-else-if="type === 'truncate' && sourceField && targetField"
                  :mapping-id="selectedMapping.id"
                  :source-path="sourceField.path"
                  :target-max-length="targetField.maxLength"
                  @close="closeDialog"
                />
                <CastConfirmDialog
                  v-else-if="
                    (type === 'cast' || type === 'date-format') && sourceField && targetField
                  "
                  :mapping-id="selectedMapping.id"
                  :source-field="sourceField"
                  :target-field="targetField"
                  @close="closeDialog"
                />
              </div>
            </MismatchCard>
          </div>
          <p v-else class="text-xs text-slate-600">
            {{
              validationStatus === 'incompatible'
                ? 'Hier is geen automatische oplossing voor.'
                : 'Geen problemen gevonden.'
            }}
          </p>
        </SolveStep>

        <!-- Steps 2 and 3 are not for a target-less coupling: the user only
             picks a storage there, so there is nothing to convert to. -->
        <SolveStep
          v-if="targetField"
          :number="2"
          title="Laat AI een regel maken"
          :open="isAiStepOpen"
          toggle-testid="ai-step-toggle"
          @toggle="isAiStepOpen = !isAiStepOpen"
        >
          <AiRuleStep
            :mapping="selectedMapping"
            :source-field="sourceField"
            :target-field="targetField"
            :target-api="targetSpec?.name"
            :current-rule="currentRule"
            :problems="claimableMismatches"
          />
        </SolveStep>

        <SolveStep
          v-if="targetField"
          :number="3"
          :title="currentRule ? 'Pas de expressie zelf aan' : 'Schrijf zelf een expressie'"
          :open="isManualStepOpen"
          toggle-testid="add-expression-btn"
          @toggle="isManualStepOpen = !isManualStepOpen"
        >
          <div ref="manualStep">
            <ExpressionEditor
              :key="manualEditorKey"
              :initial="currentRule?.expression"
              :source-reference="sourceReference"
              :problems="claimableMismatches"
              :initial-resolves="currentRule ? resolvedMismatches(currentRule) : []"
              @save="saveExpression"
              @cancel="closeManualEditor"
            />
          </div>
        </SolveStep>
      </ol>

      <!-- The result of the steps above -->
      <div v-if="hasBothSides" class="mx-4 mb-4">
        <p class="mb-1.5 text-sm font-medium text-slate-800">
          {{ targetField ? 'Transformatieregel' : 'Alternatieve opslag' }}
        </p>
        <TransformationRuleList
          :key="selectedMapping.id"
          :rules="selectedMapping.transformations"
          :mapping-id="selectedMapping.id"
          :must-pick="mustPickRule"
          :editable="!!targetField"
          :empty-text="targetField ? undefined : 'Nog geen opslag gekozen.'"
          @edit="editRule"
        />
      </div>

      <!-- Opmerking section -->
      <div class="mx-4 mb-4" data-testid="opmerking-section">
        <p class="mb-1.5 text-sm font-medium text-slate-800">Opmerking</p>

        <button
          v-if="!selectedMapping.comment && !isEditingComment"
          class="w-full text-xs border border-slate-300 text-slate-600 rounded px-3 py-1.5 hover:bg-slate-50"
          data-testid="opmerking-add-button"
          @click="startAddComment"
        >
          Opmerking toevoegen
        </button>

        <div v-else-if="isEditingComment" class="flex flex-col gap-1.5">
          <textarea
            v-model="commentDraft"
            :maxlength="MAX_COMMENT_LENGTH"
            rows="10"
            class="w-full text-sm border border-slate-300 rounded px-2 py-1.5 focus:outline-none focus:border-blue-500 resize-none"
            data-testid="opmerking-textarea"
          />
          <p
            class="text-[11px] text-right"
            :class="commentDraft.length >= MAX_COMMENT_LENGTH ? 'text-red-600' : 'text-slate-400'"
            data-testid="opmerking-char-count"
          >
            {{ commentDraft.length }}/{{ MAX_COMMENT_LENGTH }}
          </p>
          <div class="flex justify-end gap-2">
            <button
              class="px-3 py-1 text-xs text-slate-600 hover:bg-slate-100 rounded"
              data-testid="opmerking-cancel-button"
              @click="cancelCommentEdit"
            >
              Annuleren
            </button>
            <button
              class="px-3 py-1 text-xs text-white bg-blue-600 hover:bg-blue-700 rounded disabled:bg-slate-300 disabled:cursor-not-allowed"
              data-testid="opmerking-save-button"
              :disabled="!canSaveComment"
              @click="saveComment"
            >
              Opslaan
            </button>
          </div>
        </div>

        <div
          v-else
          class="relative bg-slate-50 border border-slate-200 rounded px-3 py-2"
          data-testid="opmerking-card"
        >
          <div class="flex items-start justify-between gap-2">
            <p
              class="text-sm text-slate-700 break-words flex-1 min-w-0"
              style="white-space: pre-wrap"
              data-testid="opmerking-text"
            >
              {{ selectedMapping.comment }}
            </p>
            <button
              class="shrink-0 text-slate-400 hover:text-slate-600 leading-none px-1"
              data-testid="opmerking-menu-toggle"
              aria-label="Opmerking opties"
              @click.stop="commentMenuOpen = !commentMenuOpen"
            >
              ⋮
            </button>
          </div>
          <p class="text-[11px] text-slate-400 mt-1" data-testid="opmerking-timestamp">
            {{ formatRelativeTime(selectedMapping.commentedAt!) }} ·
            {{ parseAmsterdamTime(selectedMapping.commentedAt!).toLocaleString('nl-NL') }}
          </p>
          <div
            v-if="commentMenuOpen"
            class="absolute right-2 top-8 bg-white border border-slate-200 rounded shadow-md text-xs z-10"
          >
            <button
              class="block w-full text-left px-3 py-1.5 hover:bg-slate-50"
              data-testid="opmerking-edit"
              @click="startEditComment"
            >
              Bewerken
            </button>
            <button
              class="block w-full text-left px-3 py-1.5 hover:bg-slate-50 text-red-600"
              data-testid="opmerking-remove"
              @click="requestRemoveComment"
            >
              Verwijderen
            </button>
          </div>
        </div>
      </div>
    </div>
    <!-- end scrollable body -->

    <!-- Opmerking delete confirmation overlay -->
    <div
      v-if="isConfirmingCommentRemoval"
      class="fixed inset-0 flex items-center justify-center bg-black/20 z-50"
      data-testid="opmerking-delete-confirmation"
    >
      <div class="bg-white rounded-lg shadow-lg px-6 py-5 max-w-xs w-full mx-4">
        <div class="text-sm text-slate-700 mb-4">
          <p>Weet je zeker dat je deze opmerking wilt verwijderen?</p>
        </div>
        <div class="flex justify-end gap-2">
          <button
            class="px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 rounded"
            @click="cancelRemoveComment"
          >
            Annuleren
          </button>
          <button
            class="px-3 py-1.5 text-sm text-white bg-red-500 hover:bg-red-600 rounded"
            data-testid="opmerking-confirm-delete"
            @click="confirmRemoveComment"
          >
            Verwijderen
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
