<script setup lang="ts">
import type { SchemaSpec } from '@/domain/schema'

// Filter on one or more API specs. An empty selection means "all specs".
const props = defineProps<{ specs: readonly SchemaSpec[] }>()
const selected = defineModel<readonly string[]>({ required: true })

function toggle(id: string) {
  const next = props.specs
    .map((s) => s.id)
    .filter((s) => (s === id ? !selected.value.includes(s) : selected.value.includes(s)))
  // Every spec selected is the same as no filter.
  selected.value = next.length === props.specs.length ? [] : next
}
</script>

<template>
  <div role="group" aria-label="Filter op doelschema" class="flex flex-wrap gap-1">
    <button
      type="button"
      :class="[
        'text-[11px] px-2 py-1 rounded-full border transition-colors focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:outline-none',
        selected.length === 0
          ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
          : 'bg-white text-slate-500 border-slate-200 hover:text-slate-700',
      ]"
      :aria-pressed="selected.length === 0"
      data-testid="spec-filter-all"
      @click="selected = []"
    >
      Alle schema's
    </button>
    <button
      v-for="spec in specs"
      :key="spec.id"
      type="button"
      class="inline-flex items-center gap-1.5 max-w-full min-w-0 text-[11px] px-2 py-1 rounded-full border transition-colors focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:outline-none"
      :class="
        selected.includes(spec.id)
          ? 'font-medium'
          : 'bg-white text-slate-500 border-slate-200 hover:text-slate-700'
      "
      :style="
        selected.includes(spec.id)
          ? { color: spec.color, borderColor: spec.color, backgroundColor: `${spec.color}14` }
          : undefined
      "
      :aria-pressed="selected.includes(spec.id)"
      :title="spec.name"
      :data-testid="`spec-filter-${spec.id}`"
      @click="toggle(spec.id)"
    >
      <span class="shrink-0 w-2 h-2 rounded-full" :style="{ backgroundColor: spec.color }" />
      <span class="truncate">{{ spec.name }}</span>
    </button>
  </div>
</template>
