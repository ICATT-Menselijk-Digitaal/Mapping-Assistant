<script setup lang="ts">
import { computed } from 'vue'
import type { MismatchType } from '@/types/mapping'

const props = withDefaults(
  defineProps<{
    type: MismatchType
    resolved: boolean
    manuallyResolved: boolean
    label: string
    // False when MAP can't write a correct rule for this problem itself
    // (canSolveAutomatically): the card then points to the other steps.
    solvable?: boolean
    // False when "Markeer als opgelost" must not be offered — a missing-target
    // card (Feature #194): without a name the export has no destination.
    manuallyResolvable?: boolean
    // True while the solution dialog is open in the default slot.
    solving?: boolean
  }>(),
  { solvable: true, manuallyResolvable: true, solving: false },
)

const emit = defineEmits<{
  solve: []
  'toggle-manual-resolution': []
}>()

const isDone = computed(() => props.resolved || props.manuallyResolved)
</script>

<template>
  <div class="rounded border border-slate-200 px-3 py-2" :data-testid="`mismatch-card-${type}`">
    <div class="flex items-baseline justify-between gap-2">
      <span class="min-w-0 text-sm text-slate-800">{{ label }}</span>
      <!-- "●" for every open problem, also missing-source: Feature #163's "!"
           is the Koppelingspaneel row's icon (PR #189 review). -->
      <span
        :class="isDone ? 'text-emerald-700' : 'text-amber-700'"
        class="shrink-0 text-xs"
        :data-testid="`mismatch-status-${type}`"
        >{{ isDone ? '✓ Opgelost' : '● Vereist' }}</span
      >
    </div>

    <template v-if="!isDone && !solving">
      <p
        v-if="!solvable"
        class="mt-1 text-xs text-slate-600"
        :data-testid="`mismatch-hint-${type}`"
      >
        MAP kan dit niet automatisch oplossen. Ga verder met de volgende stap.
      </p>
      <div class="mt-2 flex flex-wrap items-center gap-3 text-xs">
        <button
          v-if="solvable"
          type="button"
          class="rounded bg-blue-600 px-3 py-1 text-white hover:bg-blue-700"
          :data-testid="`mismatch-solve-${type}`"
          @click="emit('solve')"
        >
          Oplossen
        </button>
        <button
          v-if="manuallyResolvable"
          type="button"
          class="text-slate-600 hover:underline"
          title="Gebruik dit als er geen regel nodig is"
          :aria-pressed="false"
          :data-testid="`mismatch-mark-resolved-${type}`"
          @click="emit('toggle-manual-resolution')"
        >
          Markeer als opgelost
        </button>
      </div>
    </template>
    <button
      v-if="manuallyResolved && !resolved"
      type="button"
      class="mt-1 text-xs text-slate-600 hover:underline"
      :aria-pressed="true"
      :data-testid="`mismatch-mark-unresolved-${type}`"
      @click="emit('toggle-manual-resolution')"
    >
      Markeer als onopgelost
    </button>

    <slot />
  </div>
</template>
