<script setup lang="ts">
import { computed, ref } from 'vue'
import type { SchemaField } from '@/types'
import type { FieldMapping, MismatchType, TransformationRule } from '@/types/mapping'
import { useMappings } from '@/composables/useMappings'
import {
  MAX_INSTRUCTION_LENGTH,
  useTransformationSuggestions,
} from '@/composables/useTransformationSuggestions'
import { claimMismatches, expressionLabel } from '@/domain/coupling'
import ExpressionEditor from './ExpressionEditor.vue'

const props = defineProps<{
  mapping: FieldMapping
  // null for a source-less coupling: the AI then writes the value itself.
  sourceField: SchemaField | null
  targetField: SchemaField
  targetApi?: string
  // The expression a new one replaces, if any.
  currentRule?: TransformationRule
  problems: MismatchType[]
}>()

const mappings = useMappings()
const suggestions = useTransformationSuggestions()

const instruction = ref('')
const loading = computed(() => suggestions.loadingMappingIds.has(props.mapping.id))
const proposal = computed(() => suggestions.proposals[props.mapping.id])
const error = computed(() => suggestions.errors[props.mapping.id])

// Without a source field the AI has nothing to go on but the instruction.
const canGenerate = computed(
  () => !loading.value && (props.sourceField !== null || instruction.value.trim() !== ''),
)

const placeholder = computed(() =>
  props.sourceField
    ? 'Bijv. als de datum leeg is, vul dan de datum van vandaag in. Gebruik anders de datum zelf.'
    : 'Bijv. vul de datum van vandaag in.',
)

function generate() {
  if (!canGenerate.value) return
  return suggestions.generateSuggestion(
    props.mapping.id,
    props.sourceField,
    props.targetField,
    props.currentRule?.expression,
    props.targetApi,
    instruction.value,
  )
}

function accept({ expression, resolves }: { expression: string; resolves: MismatchType[] }) {
  if (!proposal.value) return
  // Once edited, the AI's label and explanation no longer describe the rule.
  const isEdited = expression !== proposal.value.expression.trim()
  mappings.setTransformationRule(props.mapping.id, {
    expression,
    ...(isEdited
      ? { label: expressionLabel(expression), source: 'manual' as const }
      : {
          label: proposal.value.label,
          source: 'ai' as const,
          aiExplanation: proposal.value.explanation || undefined,
        }),
    ...claimMismatches(resolves),
  })
  suggestions.discardProposal(props.mapping.id)
}
</script>

<template>
  <div class="space-y-2">
    <label class="block text-xs text-slate-700">
      {{
        sourceField
          ? 'Wat moet er met de waarde gebeuren?'
          : 'Welke waarde moet het doelveld krijgen?'
      }}
      <span class="text-slate-500">{{ sourceField ? '(mag leeg blijven)' : '(verplicht)' }}</span>
      <textarea
        v-model="instruction"
        rows="3"
        :maxlength="MAX_INSTRUCTION_LENGTH"
        :placeholder="placeholder"
        :required="!sourceField"
        class="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        data-testid="ai-instruction"
      />
    </label>
    <button
      type="button"
      class="w-full rounded px-3 py-1.5 text-xs disabled:cursor-not-allowed"
      :class="
        proposal
          ? 'border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:text-slate-400'
          : 'bg-blue-600 text-white hover:bg-blue-700 disabled:bg-slate-300'
      "
      :disabled="!canGenerate"
      data-testid="ai-suggestion-btn"
      @click="generate"
    >
      {{ loading ? 'Regel wordt gemaakt…' : proposal ? 'Opnieuw maken' : 'Maak regel met AI' }}
    </button>
    <p v-if="error" class="text-xs text-red-700" role="alert" data-testid="ai-error">
      {{ error }}
    </p>
    <div
      v-if="proposal && !loading"
      class="space-y-2 rounded border border-slate-300 p-3"
      data-testid="ai-proposal"
    >
      <p class="text-sm font-medium text-slate-800">Voorstel: {{ proposal.label }}</p>
      <p v-if="proposal.explanation" class="text-xs text-slate-600">{{ proposal.explanation }}</p>
      <ExpressionEditor
        :key="proposal.expression"
        name="ai-expression"
        :initial="proposal.expression"
        :problems="problems"
        :initial-resolves="problems"
        :save-label="currentRule ? 'Huidige regel vervangen' : 'Regel gebruiken'"
        cancel-label="Weggooien"
        @save="accept"
        @cancel="suggestions.discardProposal(mapping.id)"
      />
    </div>
  </div>
</template>
