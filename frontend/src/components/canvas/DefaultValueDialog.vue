<script setup lang="ts">
import { computed, ref } from 'vue'
import type { SchemaField } from '@/types'
import { useMappings } from '@/composables/useMappings'
import { supportsStaticValue, validateStaticValue } from '@/utils/validateStaticValue'
import MismatchDialogShell from './MismatchDialogShell.vue'

const props = defineProps<{
  mappingId: string
  targetField: SchemaField
  // Absent on a source-less coupling: the value then always applies, instead
  // of only when the source is empty.
  sourcePath?: string
}>()
const emit = defineEmits<{ close: [] }>()

const store = useMappings()
const value = ref('')
const error = ref<string | null>(null)

const placeholder = computed(() => {
  if (props.targetField.dataType !== 'date') return undefined
  return props.targetField.dateNotation === 'date-time' ? 'JJJJ-MM-DDTUU:MM:SSZ' : 'JJJJ-MM-DD'
})

// A fixed set of allowed values is picked from a list instead of typed.
const options = computed(() => {
  if (props.targetField.dataType === 'boolean')
    return [
      { value: 'true', label: 'Ja (true)' },
      { value: 'false', label: 'Nee (false)' },
    ]
  return props.targetField.enumValues?.map((v) => ({ value: v, label: v }))
})

const canSave = computed(() => value.value.trim() !== '')

function save() {
  const dataType = props.targetField.dataType
  if (!canSave.value || !supportsStaticValue(dataType)) return
  const trimmed = value.value.trim()
  const result = validateStaticValue(trimmed, dataType, {
    maxLength: props.targetField.maxLength,
    dateNotation: props.targetField.dateNotation,
  })
  if (!result.valid) {
    error.value = result.error
    return
  }
  store.addSolution(
    props.mappingId,
    {
      type: props.sourcePath === undefined ? 'static-value' : 'default',
      value: trimmed,
      dataType,
    },
    props.sourcePath,
  )
  emit('close')
}
</script>

<template>
  <MismatchDialogShell
    title="Standaardwaarde instellen"
    :can-save="canSave"
    @close="emit('close')"
    @save="save"
  >
    <p class="text-xs text-slate-600">
      {{
        sourcePath === undefined
          ? 'Het doelveld krijgt altijd deze waarde.'
          : 'Het doelveld krijgt deze waarde als het bronveld leeg is.'
      }}
    </p>
    <label class="block text-sm">
      Standaardwaarde
      <select
        v-if="options"
        v-model="value"
        class="mt-1 block w-full rounded border border-slate-300 px-2 py-1 text-sm"
        data-testid="default-value-input"
        @change="error = null"
      >
        <option value="" disabled>Kies een waarde</option>
        <option v-for="option in options" :key="option.value" :value="option.value">
          {{ option.label }}
        </option>
      </select>
      <input
        v-else
        v-model="value"
        type="text"
        class="mt-1 block w-full rounded border px-2 py-1 text-sm"
        :class="error ? 'border-red-400' : 'border-slate-300'"
        :placeholder="placeholder"
        data-testid="default-value-input"
        @input="error = null"
      />
    </label>
    <p v-if="error" class="text-xs text-red-700" role="alert" data-testid="default-value-error">
      {{ error }}
    </p>
  </MismatchDialogShell>
</template>
