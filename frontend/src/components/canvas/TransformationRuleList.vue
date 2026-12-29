<script setup lang="ts">
import type { TransformationRule } from '@/types/mapping'
import { useMappings } from '@/composables/useMappings'
import { MISMATCH_LABELS, resolvedMismatches, ruleTitle } from '@/domain/coupling'

/**
 * The coupling's result: its one expression, plus the storage name on a
 * target-less coupling. With `mustPick`, an older coupling has several
 * expressions and the user picks the one to keep.
 */
withDefaults(
  defineProps<{
    rules: TransformationRule[]
    mappingId: string
    mustPick?: boolean
    // False when the panel has no expression step to edit in.
    editable?: boolean
    emptyText?: string
  }>(),
  { editable: true, emptyText: 'Nog geen regel.' },
)
const emit = defineEmits<{ edit: [] }>()

const store = useMappings()

const SOURCE_LABELS: Record<string, string> = {
  manual: 'zelf geschreven',
  'mismatch-solution': 'automatisch',
  ai: 'AI',
}

function resolvedText(rule: TransformationRule): string {
  return resolvedMismatches(rule)
    .map((type) => MISMATCH_LABELS[type])
    .join('; ')
}

// An alternative storage is a name, not an expression.
function isExpression(rule: TransformationRule): boolean {
  return rule.resolvesMismatch !== 'missing-target'
}
</script>

<template>
  <div class="space-y-1.5" data-testid="transformation-rule-list">
    <p v-if="mustPick" class="text-xs text-slate-700" data-testid="pick-rule-hint">
      Deze koppeling heeft nog meerdere regels uit een eerdere versie. Een koppeling heeft er één.
      Houd de regel die klopt; daarna kun je die verder aanpassen.
    </p>
    <div
      v-for="rule in rules"
      :key="rule.id"
      class="rounded border border-slate-200 px-3 py-2"
      :data-testid="`rule-card-${rule.id}`"
    >
      <p class="break-words text-sm text-slate-800">
        {{ ruleTitle(rule) }}
        <span class="text-xs text-slate-500"
          >({{ SOURCE_LABELS[rule.source] ?? rule.source }})</span
        >
      </p>
      <p v-if="rule.aiExplanation" class="mt-0.5 break-words text-xs text-slate-600">
        {{ rule.aiExplanation }}
      </p>
      <p v-if="resolvedMismatches(rule).length > 0" class="mt-0.5 text-xs text-slate-500">
        Lost op: {{ resolvedText(rule) }}
      </p>
      <p
        v-if="isExpression(rule)"
        class="mt-1 break-all rounded bg-slate-50 px-2 py-1 font-mono text-xs text-slate-600"
      >
        {{ rule.expression }}
      </p>
      <div class="mt-1.5 flex gap-3 text-xs">
        <button
          v-if="mustPick && isExpression(rule)"
          type="button"
          class="text-blue-700 hover:underline"
          :data-testid="`rule-keep-${rule.id}`"
          @click="store.keepTransformationRule(mappingId, rule.id)"
        >
          Deze houden, de rest verwijderen
        </button>
        <template v-else>
          <button
            v-if="editable && isExpression(rule)"
            type="button"
            class="text-blue-700 hover:underline"
            :data-testid="`rule-edit-${rule.id}`"
            @click="emit('edit')"
          >
            Bewerken
          </button>
          <button
            type="button"
            class="text-slate-600 hover:text-red-700 hover:underline"
            :data-testid="`rule-delete-${rule.id}`"
            @click="store.removeTransformationRule(mappingId, rule.id)"
          >
            Verwijderen
          </button>
        </template>
      </div>
    </div>

    <p v-if="rules.length === 0" class="text-xs text-slate-500">{{ emptyText }}</p>
  </div>
</template>
