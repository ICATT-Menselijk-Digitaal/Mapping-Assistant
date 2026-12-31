<script setup lang="ts">
import { computed } from 'vue'
import FieldPath from '@/components/canvas/FieldPath.vue'
import MismatchDialogShell from '@/components/canvas/MismatchDialogShell.vue'
import SpecBadge from '@/components/canvas/SpecBadge.vue'
import type { IncompleteObject } from '@/domain/requiredFields'

const props = defineProps<{ objects: readonly IncompleteObject[]; showSpec: boolean }>()
const emit = defineEmits<{ confirm: []; close: [] }>()

const count = computed(() => props.objects.reduce((sum, o) => sum + o.missing.length, 0))
</script>

<template>
  <MismatchDialogShell
    title="Koppelingsset is nog niet compleet"
    save-label="Toch exporteren"
    @close="emit('close')"
    @save="emit('confirm')"
  >
    <p class="text-sm text-slate-600">
      {{
        count === 1
          ? 'Er is nog 1 verplicht doelveld'
          : `Er zijn nog ${count} verplichte doelvelden`
      }}
      zonder koppeling, in objecten die je al deels hebt gekoppeld:
    </p>
    <!-- Room for about 10 fields, less in a low window; the rest scrolls. -->
    <div
      class="max-h-[min(17rem,50vh)] overflow-y-auto space-y-3 border border-slate-200 rounded p-2"
      tabindex="0"
      aria-label="Ontbrekende velden"
    >
      <section v-for="object in objects" :key="object.key" data-testid="incomplete-object">
        <h4
          v-if="object.name || (showSpec && object.spec)"
          class="flex items-center gap-2 text-sm font-medium text-slate-800"
        >
          <span v-if="object.name" class="break-words min-w-0">{{ object.name }}</span>
          <SpecBadge v-if="showSpec && object.spec" :spec="object.spec" />
        </h4>
        <ul class="mt-1 space-y-1 list-disc pl-5 text-slate-600">
          <li
            v-for="{ field, anyChild } in object.missing"
            :key="field.id"
            class="text-[13px] break-words"
            data-testid="missing-field"
          >
            <span class="font-mono"><FieldPath :path="field.path" /></span>
            <template v-if="anyChild"> (minstens één veld hierin)</template>
          </li>
        </ul>
      </section>
    </div>
  </MismatchDialogShell>
</template>
