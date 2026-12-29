<script setup lang="ts">
import { computed, ref } from 'vue'
import type { MismatchType } from '@/types/mapping'
import { MISMATCH_LABELS } from '@/domain/coupling'
import { jsonataSyntaxError } from '@/utils/jsonataExpression'

/** JSONata input with live validation; only a valid expression can be saved. */
const props = withDefaults(
  defineProps<{
    initial?: string
    saveLabel?: string
    cancelLabel?: string
    // Shown when given: how to refer to the source field, with a button to insert it.
    sourceReference?: string
    // The coupling's problems. The user ticks which ones the expression solves,
    // as MAP can't tell.
    problems?: MismatchType[]
    initialResolves?: MismatchType[]
    // Prefix of the data-testids, as several editors can be on screen.
    name?: string
  }>(),
  {
    initial: '',
    saveLabel: 'Opslaan',
    cancelLabel: 'Annuleren',
    sourceReference: undefined,
    problems: () => [],
    initialResolves: () => [],
    name: 'expression',
  },
)
const emit = defineEmits<{
  save: [result: { expression: string; resolves: MismatchType[] }]
  cancel: []
}>()

const expression = ref(props.initial)
const resolves = ref<MismatchType[]>([...props.initialResolves])
const input = ref<HTMLTextAreaElement | null>(null)

const trimmed = computed(() => expression.value.trim())
const syntaxError = computed(() => (trimmed.value ? jsonataSyntaxError(trimmed.value) : null))
const canSave = computed(() => trimmed.value !== '' && syntaxError.value === null)

function insertSource() {
  const el = input.value
  const at = el?.selectionStart ?? expression.value.length
  const end = el?.selectionEnd ?? at
  expression.value =
    expression.value.slice(0, at) + props.sourceReference + expression.value.slice(end)
  el?.focus()
}

function save() {
  if (!canSave.value) return
  emit('save', {
    expression: trimmed.value,
    resolves: props.problems.filter((type) => resolves.value.includes(type)),
  })
}
</script>

<template>
  <div class="space-y-2" :data-testid="`${name}-editor`">
    <textarea
      ref="input"
      v-model="expression"
      rows="4"
      spellcheck="false"
      aria-label="JSONata-expressie"
      :aria-invalid="syntaxError !== null"
      class="w-full rounded border px-2 py-1.5 font-mono text-xs focus:outline-none focus:ring-1"
      :class="
        syntaxError
          ? 'border-red-400 focus:ring-red-400'
          : 'border-slate-300 focus:border-blue-500 focus:ring-blue-500'
      "
      placeholder="JSONata-expressie…"
      :data-testid="`${name}-input`"
    />
    <p
      v-if="syntaxError"
      class="break-words text-xs text-red-700"
      role="alert"
      :data-testid="`${name}-error`"
    >
      Ongeldige expressie: {{ syntaxError }}
    </p>
    <p v-else-if="trimmed" class="text-xs text-slate-500" :data-testid="`${name}-valid`">
      ✓ Geldig geschreven
    </p>
    <button
      v-if="sourceReference"
      type="button"
      class="block max-w-full break-all text-left text-xs text-blue-700 hover:underline"
      :data-testid="`${name}-insert-source`"
      @click="insertSource"
    >
      + Bronveld invoegen: <span class="font-mono">{{ sourceReference }}</span>
    </button>
    <fieldset v-if="problems.length > 0" class="space-y-1 text-xs text-slate-700">
      <legend class="mb-1 text-slate-500">Welke problemen lost dit op?</legend>
      <label v-for="type in problems" :key="type" class="flex items-start gap-2">
        <input
          v-model="resolves"
          type="checkbox"
          :value="type"
          class="mt-0.5"
          :data-testid="`${name}-resolves-${type}`"
        />
        <span>{{ MISMATCH_LABELS[type] }}</span>
      </label>
    </fieldset>
    <div class="flex justify-end gap-2">
      <button
        type="button"
        class="rounded border border-slate-300 px-3 py-1 text-xs text-slate-700 hover:bg-slate-50"
        :data-testid="`${name}-cancel-btn`"
        @click="emit('cancel')"
      >
        {{ cancelLabel }}
      </button>
      <button
        type="button"
        class="rounded bg-blue-600 px-3 py-1 text-xs text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
        :disabled="!canSave"
        :data-testid="`${name}-save-btn`"
        @click="save"
      >
        {{ saveLabel }}
      </button>
    </div>
  </div>
</template>
