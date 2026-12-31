import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import type { Schema } from '@/domain/schema'
import type { MappingSide } from '@/domain/coupling'
import type { SchemaField } from '@/types'
import { useSourceSchema } from './useSourceSchema'
import { useTargetSpecs } from './useTargetSpecs'

const STORAGE_KEYS: Record<MappingSide, string> = {
  source: 'ma_suggestion_scope_source_root_ids',
  target: 'ma_suggestion_scope_target_root_ids',
}

function readStored(side: MappingSide): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS[side])
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

function writeStored(side: MappingSide, ids: readonly string[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS[side], JSON.stringify(ids))
  } catch {
    // localStorage unavailable — best-effort persistence
  }
}

export function leavesUnder(schema: Schema, rootIds: Iterable<string>): SchemaField[] {
  const ids = new Set(rootIds)
  if (ids.size === 0) return []
  const out: SchemaField[] = []
  const seen = new Set<string>()
  function collect(fieldId: string) {
    if (seen.has(fieldId)) return
    seen.add(fieldId)
    const children = schema.childrenOf(fieldId)
    if (children.length === 0) {
      const f = schema.byId(fieldId)
      if (f) out.push(f)
      return
    }
    for (const child of children) collect(child.id)
  }
  for (const id of ids) collect(id)
  return out
}

export const useSuggestionScope = defineStore('suggestionScope', () => {
  const selectedSourceRootIds = ref<Set<string>>(new Set(readStored('source')))
  const selectedTargetRootIds = ref<Set<string>>(new Set(readStored('target')))

  watch(selectedSourceRootIds, (set) => writeStored('source', [...set]), { flush: 'sync' })
  watch(selectedTargetRootIds, (set) => writeStored('target', [...set]), { flush: 'sync' })

  function ref_(side: MappingSide) {
    return side === 'source' ? selectedSourceRootIds : selectedTargetRootIds
  }

  // The scope is ticked in the schema panels, so it has to use the schemas shown
  // there: the full parse lacks inline fields and those a schema gets via `allOf`.
  const { displayedSchema: sourceSchema } = useSourceSchema()
  const { displayedSchema: targetSchema } = useTargetSpecs()

  const hasSourceSelection = computed(() => selectedSourceRootIds.value.size > 0)
  const hasTargetSelection = computed(() => selectedTargetRootIds.value.size > 0)

  function isSelected(side: MappingSide, rootId: string): boolean {
    return ref_(side).value.has(rootId)
  }

  function toggle(side: MappingSide, rootId: string): void {
    const target = ref_(side)
    const next = new Set(target.value)
    if (next.has(rootId)) next.delete(rootId)
    else next.add(rootId)
    target.value = next
  }

  function clear(side: MappingSide): void {
    ref_(side).value = new Set()
  }

  /**
   * Take over a side's selection from the main window. An equal selection is
   * left alone, so watchers only react to a real change.
   */
  function replaceSelection(side: MappingSide, rootIds: readonly string[]): void {
    const target = ref_(side)
    const next = new Set(rootIds)
    if (next.size === target.value.size && [...next].every((id) => target.value.has(id))) return
    target.value = next
  }

  // Auto-prune: whenever a side's schema changes, drop any stored root IDs
  // that no longer reference a valid root. Callers used to have to invoke
  // pruneAgainst manually from a schema watcher; the store now owns the
  // invariant, so scopedSourceLeaves / scopedTargetLeaves can never point at
  // removed roots.
  function pruneAgainst(side: MappingSide, schema: Schema): void {
    const valid = new Set(schema.roots.map((f) => f.id))
    const target = ref_(side)
    const filtered = [...target.value].filter((id) => valid.has(id))
    if (filtered.length !== target.value.size) {
      target.value = new Set(filtered)
    }
  }

  watch(sourceSchema, (schema) => pruneAgainst('source', schema), {
    immediate: true,
    flush: 'sync',
  })
  watch(targetSchema, (schema) => pruneAgainst('target', schema), {
    immediate: true,
    flush: 'sync',
  })

  const scopedSourceLeaves = computed<SchemaField[]>(() =>
    leavesUnder(sourceSchema.value, selectedSourceRootIds.value),
  )
  const scopedTargetLeaves = computed<SchemaField[]>(() =>
    leavesUnder(targetSchema.value, selectedTargetRootIds.value),
  )

  return {
    selectedSourceRootIds,
    selectedTargetRootIds,
    hasSourceSelection,
    hasTargetSelection,
    isSelected,
    toggle,
    clear,
    replaceSelection,
    scopedSourceLeaves,
    scopedTargetLeaves,
  }
})
