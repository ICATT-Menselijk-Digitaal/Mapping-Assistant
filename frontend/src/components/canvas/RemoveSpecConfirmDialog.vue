<script setup lang="ts">
import type { MappingSide } from '@/domain/coupling'
import MismatchDialogShell from './MismatchDialogShell.vue'

defineProps<{ side: MappingSide; specName: string; couplingCount: number }>()
const emit = defineEmits<{ confirm: []; close: [] }>()
</script>

<template>
  <MismatchDialogShell
    :title="side === 'source' ? 'Bronschema verwijderen?' : 'Doelschema verwijderen?'"
    save-label="Verwijderen"
    @close="emit('close')"
    @save="emit('confirm')"
  >
    <p class="text-sm text-slate-600">
      <span class="font-medium text-slate-800 break-words">{{ specName }}</span>
      wordt verwijderd<template v-if="couplingCount > 0"
        >, samen met
        <span class="font-medium text-slate-800" data-testid="remove-spec-coupling-count">{{
          couplingCount === 1 ? '1 koppeling' : `${couplingCount} koppelingen`
        }}</span>
        {{ side === 'source' ? 'vanuit' : 'naar' }} dit schema</template
      >. Dit kan niet ongedaan worden gemaakt.
    </p>
  </MismatchDialogShell>
</template>
