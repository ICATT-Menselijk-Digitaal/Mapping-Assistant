<script setup lang="ts">
import MismatchDialogShell from '@/components/canvas/MismatchDialogShell.vue'

defineProps<{ fileName: string }>()
const emit = defineEmits<{ confirm: []; close: [] }>()
</script>

<template>
  <MismatchDialogShell
    title="Huidig werk vervangen?"
    save-label="Importeren"
    @close="emit('close')"
    @save="emit('confirm')"
  >
    <p class="text-sm text-slate-600">
      Je hebt al gegevens in de applicatie. Als je
      <span class="font-medium text-slate-800 break-words">{{ fileName }}</span>
      importeert, gaan je huidige schema's en koppelingen verloren.
    </p>
    <p class="text-sm text-slate-600">
      Wil je je huidige werk bewaren? Annuleer dan en exporteer eerst je koppelingsset.
    </p>
  </MismatchDialogShell>
</template>
