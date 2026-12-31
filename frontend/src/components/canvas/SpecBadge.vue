<script setup lang="ts">
import type { SchemaSpec } from '@/domain/schema'

// Names the API spec a target field comes from. Always shows the name next to
// the colour, so the colour is never the only way to tell specs apart.
defineProps<{ spec: SchemaSpec }>()
</script>

<template>
  <span
    class="inline-flex items-center gap-1 max-w-full min-w-0 font-sans text-[11px] leading-none px-1.5 py-0.5 rounded font-medium align-middle"
    :style="{ color: spec.color, backgroundColor: `${spec.color}14` }"
    :title="`Doelschema: ${spec.name}`"
    data-testid="spec-badge"
  >
    <span class="shrink-0 w-1.5 h-1.5 rounded-full" :style="{ backgroundColor: spec.color }" />
    <span class="truncate leading-tight">{{ spec.name }}</span>
  </span>
</template>
