<script setup lang="ts">
import { computed } from 'vue'
import type { SchemaField } from '@/types'
import { dataTypeLabel, ENUM_BADGE, fieldTypeBadge } from '@/utils/fieldTypeBadge'

// The same tags as a field has in the schema panels, so it is recognisable.
const props = defineProps<{ field: SchemaField }>()

const type = computed(() => fieldTypeBadge(props.field.dataType, props.field.dateNotation))
const TAG = 'text-[11px] leading-none px-1.5 py-0.5 rounded font-medium'
</script>

<template>
  <span class="flex shrink-0 items-center gap-1" data-testid="field-badges">
    <span
      :class="[TAG, type.bg, type.text]"
      :title="dataTypeLabel(field.dataType, field.dateNotation)"
      >{{ type.label }}</span
    >
    <span
      v-if="field.enumValues?.length"
      :class="[TAG, ENUM_BADGE.bg, ENUM_BADGE.text]"
      title="vaste waarden"
      >{{ ENUM_BADGE.label }}</span
    >
    <span
      v-if="field.required"
      class="rounded bg-red-50 px-1 py-0.5 text-[10px] font-bold leading-none tracking-wide text-red-600"
      title="verplicht"
      >REQ</span
    >
  </span>
</template>
