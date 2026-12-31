<script setup lang="ts">
import { computed, ref } from 'vue'
import type { DateNotation, SchemaField } from '@/types/schema'
import type { CastParams, ExpressionSolution, TextDateNotation } from '@/types/mapping'
import { useMappings } from '@/composables/useMappings'
import { dataTypeLabel } from '@/utils/fieldTypeBadge'
import MismatchDialogShell from './MismatchDialogShell.vue'

const props = defineProps<{
  mappingId: string
  sourceField: SchemaField
  targetField: SchemaField
}>()
const emit = defineEmits<{ close: [] }>()

const store = useMappings()

// Two dates of which only one has a time (the date-format problem).
const dateFormat = computed(() => {
  const { dateNotation: from } = props.sourceField
  const { dateNotation: to } = props.targetField
  return from && to ? { type: 'date-format' as const, from, to } : null
})

const pair = computed(() => `${props.sourceField.dataType}-${props.targetField.dataType}`)

const decimalSeparator = ref<'.' | ','>('.')

const trueValues = ref('true, ja, j, 1')
const falseValues = ref('false, nee, n, 0')
// Leaving other texts empty is no option when nothing fills the empty value:
// with an optional source the "leeg" problem gets its own default.
const canBeEmpty = computed(() => !props.targetField.required || !props.sourceField.required)
const otherwise = ref<'' | 'true' | 'false' | 'null'>(canBeEmpty.value ? 'null' : '')

const sourceNotation = ref<TextDateNotation>('iso')
const targetNotation = ref<DateNotation>(props.targetField.dateNotation ?? 'date')

const splitValues = (text: string) =>
  text
    .split(',')
    .map((v) => v.trim())
    .filter((v) => v !== '')

const overlap = computed(() => {
  const falses = splitValues(falseValues.value).map((v) => v.toLowerCase())
  return splitValues(trueValues.value).find((v) => falses.includes(v.toLowerCase()))
})

const canSave = computed(
  () =>
    pair.value !== 'string-boolean' ||
    (splitValues(trueValues.value).length > 0 &&
      splitValues(falseValues.value).length > 0 &&
      overlap.value === undefined &&
      otherwise.value !== ''),
)

function castParams(): CastParams {
  const params: CastParams = {
    type: 'cast',
    from: props.sourceField.dataType,
    to: props.targetField.dataType,
  }
  switch (pair.value) {
    case 'string-number':
      return { ...params, decimalSeparator: decimalSeparator.value }
    case 'string-boolean':
      return {
        ...params,
        trueValues: splitValues(trueValues.value),
        falseValues: splitValues(falseValues.value),
        otherwise: otherwise.value || undefined,
      }
    case 'string-date':
      return {
        ...params,
        sourceNotation: sourceNotation.value,
        targetNotation: targetNotation.value,
      }
    default:
      return params
  }
}

function save() {
  if (!canSave.value) return
  const params: ExpressionSolution = dateFormat.value ?? castParams()
  store.addSolution(props.mappingId, params, props.sourceField.path)
  emit('close')
}

const INPUT = 'mt-1 block w-full rounded border border-slate-300 px-2 py-1 text-sm'
</script>

<template>
  <MismatchDialogShell
    title="Type omzetten"
    save-label="Bevestigen"
    :can-save="canSave"
    @close="emit('close')"
    @save="save"
  >
    <p class="text-sm text-slate-600">
      Van {{ dataTypeLabel(sourceField.dataType, sourceField.dateNotation) }} naar
      {{ dataTypeLabel(targetField.dataType, targetField.dateNotation) }}.
      <template v-if="dateFormat?.to === 'date'">De tijd vervalt.</template>
      <template v-else-if="dateFormat">De tijd wordt 00:00 (UTC).</template>
      <template v-else-if="pair === 'number-boolean'"
        >0 wordt nee, elk ander getal wordt ja.</template
      >
      <template v-else-if="pair === 'boolean-number'">Ja wordt 1, nee wordt 0.</template>
      <template v-else-if="pair === 'boolean-string'">
        Ja wordt "true", nee wordt "false".
      </template>
      <template v-else-if="pair === 'date-string'">De notatie blijft hetzelfde.</template>
    </p>

    <template v-if="pair === 'string-number'">
      <label class="block text-sm">
        Hoe zijn de getallen geschreven?
        <select v-model="decimalSeparator" :class="INPUT" data-testid="cast-decimal">
          <option value=".">Met een punt: 1250.50</option>
          <option value=",">Met een komma: 1.250,50</option>
        </select>
      </label>
      <p class="text-xs text-slate-500">
        Tekst die geen getal is, geeft een fout tijdens de migratie.
      </p>
    </template>

    <template v-else-if="pair === 'string-boolean'">
      <label class="block text-sm">
        Deze teksten worden ja
        <input v-model="trueValues" type="text" :class="INPUT" data-testid="cast-true-values" />
      </label>
      <label class="block text-sm">
        Deze teksten worden nee
        <input v-model="falseValues" type="text" :class="INPUT" data-testid="cast-false-values" />
      </label>
      <p v-if="overlap" class="text-xs text-red-700" role="alert" data-testid="cast-overlap">
        "{{ overlap }}" staat bij ja en bij nee.
      </p>
      <p v-else class="text-xs text-slate-500">Scheid met komma's. Hoofdletters maken niet uit.</p>
      <label class="block text-sm">
        Elke andere tekst wordt
        <select v-model="otherwise" :class="INPUT" data-testid="cast-otherwise">
          <option v-if="!canBeEmpty" value="" disabled>Maak een keuze</option>
          <option v-if="canBeEmpty" value="null">leeg</option>
          <option value="true">ja</option>
          <option value="false">nee</option>
        </select>
      </label>
    </template>

    <template v-else-if="pair === 'string-date'">
      <label class="block text-sm">
        Hoe is de datum nu geschreven?
        <select v-model="sourceNotation" :class="INPUT" data-testid="cast-source-notation">
          <option value="iso">2026-12-29</option>
          <option value="d-m-y">29-12-2026</option>
          <option value="d/m/y">29/12/2026</option>
          <option value="ymd">20261229</option>
        </select>
      </label>
      <!-- Only when the schema doesn't say. -->
      <label v-if="!targetField.dateNotation" class="block text-sm">
        Wat verwacht het doelveld?
        <select v-model="targetNotation" :class="INPUT" data-testid="cast-target-notation">
          <option value="date">Alleen datum (2026-12-29)</option>
          <option value="date-time">Datum en tijd (2026-12-29T00:00:00Z)</option>
        </select>
      </label>
      <p class="text-xs text-slate-500">
        Tekst in een andere notatie of een datum die niet bestaat, wordt leeg.
      </p>
    </template>
  </MismatchDialogShell>
</template>
