<script setup lang="ts">
/**
 * One numbered step in the coupling detail's "Zo los je het op" list. A
 * collapsed step keeps its content mounted, so half-typed input survives.
 */
withDefaults(
  defineProps<{
    // Absent when it is the only step.
    number?: number
    title: string
    // Steps without a toggle are always open.
    collapsible?: boolean
    open?: boolean
    toggleTestid?: string
  }>(),
  { collapsible: true, open: true, toggleTestid: undefined, number: undefined },
)
const emit = defineEmits<{ toggle: [] }>()
</script>

<template>
  <li class="border-t border-slate-200 py-3 first:border-t-0">
    <component
      :is="collapsible ? 'button' : 'div'"
      :type="collapsible ? 'button' : undefined"
      class="flex w-full items-start gap-2.5 text-left rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      :aria-expanded="collapsible ? open : undefined"
      :data-testid="toggleTestid"
      @click="collapsible && emit('toggle')"
    >
      <span
        v-if="number !== undefined"
        class="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-100 text-[11px] font-semibold text-blue-700"
        aria-hidden="true"
        >{{ number }}</span
      >
      <span class="min-w-0 flex-1">
        <span class="block text-sm font-medium text-slate-800">{{ title }}</span>
      </span>
      <span
        v-if="collapsible"
        class="shrink-0 text-lg leading-5 text-slate-500"
        aria-hidden="true"
        >{{ open ? '▾' : '▸' }}</span
      >
    </component>
    <div v-show="open" class="mt-2.5">
      <slot />
    </div>
  </li>
</template>
