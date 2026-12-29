<script setup lang="ts">
import { ref, computed } from 'vue'
import { useMappings } from '@/composables/useMappings'
import MismatchDialogShell from './MismatchDialogShell.vue'

const props = defineProps<{ mappingId: string; sourcePath: string; targetMaxLength?: number }>()
const emit = defineEmits<{ close: [] }>()

const store = useMappings()
const maxLength = ref<number | null>(props.targetMaxLength ?? null)
// v-model.number gives '' for an emptied input.
const isTooLong = computed(
  () => props.targetMaxLength !== undefined && Number(maxLength.value) > props.targetMaxLength,
)
const canSave = computed(
  () => Number.isInteger(maxLength.value) && Number(maxLength.value) > 0 && !isTooLong.value,
)

function save() {
  if (!canSave.value || maxLength.value === null) return
  store.addSolution(
    props.mappingId,
    { type: 'truncate', maxLength: maxLength.value },
    props.sourcePath,
  )
  emit('close')
}
</script>

<template>
  <MismatchDialogShell
    title="Afkappen op maximale lengte"
    :can-save="canSave"
    @close="emit('close')"
    @save="save"
  >
    <label class="block text-sm">
      Maximale lengte
      <input
        v-model.number="maxLength"
        type="number"
        min="1"
        class="mt-1 block w-full border rounded px-2 py-1 text-sm"
        placeholder="bijv. 50"
      />
    </label>
    <p v-if="isTooLong" class="text-xs text-red-700" role="alert" data-testid="truncate-error">
      Het doelveld heeft plaats voor maximaal {{ targetMaxLength }} tekens.
    </p>
    <p v-else class="text-xs text-slate-500">
      Langere tekst wordt afgekapt en eindigt op "...". De puntjes tellen mee.
    </p>
  </MismatchDialogShell>
</template>
