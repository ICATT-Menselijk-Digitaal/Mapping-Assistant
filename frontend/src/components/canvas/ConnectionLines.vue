<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted, nextTick, computed } from 'vue'
import type { Schema } from '@/domain/schema'
import type { MappingSide } from '@/domain/coupling'
import { specOfField } from '@/domain/targetSpecs'
import { useMappings } from '@/composables/useMappings'
import { useAISuggestions } from '@/composables/useAISuggestions'
import { storeToRefs } from 'pinia'

// Bug #160: sourceSchema/targetSchema are optional and used to react to a
// schema finishing its (async) load, and to colour lines by target spec —
// recalculate() itself still reads field positions straight from the DOM by
// id, same as always.
const props = defineProps<{
  sourceSchema?: Schema
  targetSchema?: Schema
}>()

const mappingsStore = useMappings()
const { mappings, selectedMappingId, hoveredMappingId, hoveredFieldId, hoveredFieldSide } =
  storeToRefs(mappingsStore)
const aiStore = useAISuggestions()
const {
  tracedSuggestionId,
  selectionNonce: traceSelectionNonce,
  suggestions: aiSuggestions,
  lowConfidenceSuggestions: aiLowConfidenceSuggestions,
} = storeToRefs(aiStore)

interface LineCoords {
  id: string
  x1: number
  y1: number
  x2: number
  y2: number
}

interface DotCoords {
  key: string
  x: number
  y: number
  color?: string
}

// Carries the mapping id too — unlike a plain collapsed-group dot, this dot
// is a coupling's only visual presence on the canvas, so it must be
// clickable to select it the same way a regular connection line is.
interface DefaultValueDotCoords extends DotCoords {
  id: string
  // The side the coupling's only field is on: 'target' for a source-less
  // (default-value) coupling, 'source' for a target-less (alternative-
  // storage) one (Feature #194).
  side: MappingSide
}

const lines = ref<LineCoords[]>([])
const dots = ref<DotCoords[]>([])
// One dot per source-less ("default-value") coupling's target field — these
// never get a line, since there is no source endpoint to draw from.
const defaultValueDots = ref<DefaultValueDotCoords[]>([])
const traceLine = ref<LineCoords | null>(null)
const svgRef = ref<SVGSVGElement | null>(null)

function bezierPath(line: LineCoords): string {
  const dx = (line.x2 - line.x1) * 0.4
  return `M ${line.x1} ${line.y1} C ${line.x1 + dx} ${line.y1}, ${line.x2 - dx} ${line.y2}, ${line.x2} ${line.y2}`
}

const DEFAULT_COLOR = '#6366f1'
const DEFAULT_FOCUS_COLOR = '#4f46e5'

// With several target specs, a line has the colour of the spec it leads to.
const specColors = computed(() => {
  const colors = new Map<string, string>()
  const schema = props.targetSchema
  if (!schema || schema.specs.length < 2) return colors
  for (const m of mappings.value) {
    const color = specOfField(schema, m.targetFieldId)?.color
    if (color) colors.set(m.id, color)
  }
  return colors
})

function colorOf(mappingId: string, focused: boolean): string {
  return specColors.value.get(mappingId) ?? (focused ? DEFAULT_FOCUS_COLOR : DEFAULT_COLOR)
}

// A mapping is "focused" when it is selected, hovered directly, or one of
// its own fields is hovered in the schema panel — any of these should make
// its line stand out and dim every other line.
const focusedMappingIds = computed(() => {
  const ids = new Set<string>()
  if (selectedMappingId.value) ids.add(selectedMappingId.value)
  if (hoveredMappingId.value) ids.add(hoveredMappingId.value)
  if (hoveredFieldId.value && hoveredFieldSide.value) {
    for (const m of mappings.value) {
      const matches =
        hoveredFieldSide.value === 'source'
          ? m.sourceFieldId === hoveredFieldId.value
          : m.targetFieldId === hoveredFieldId.value
      if (matches) ids.add(m.id)
    }
  }
  return ids
})

// Path geometry only depends on the measured positions, so it is built once
// per recalculate() rather than on every hover (Feature #195).
const linePaths = computed(() => lines.value.map((line) => ({ ...line, path: bezierPath(line) })))

const linesWithMeta = computed(() => {
  const focusedIds = focusedMappingIds.value
  return linePaths.value.map((line) => {
    const focused = focusedIds.has(line.id)
    return {
      ...line,
      focused,
      color: colorOf(line.id, focused),
      dimmed: focusedIds.size > 0 && !focused,
      selected: line.id === selectedMappingId.value,
    }
  })
})

const defaultValueDotsWithMeta = computed(() =>
  defaultValueDots.value.map((dot) => {
    const focused = focusedMappingIds.value.has(dot.id)
    const dimmed = focusedMappingIds.value.size > 0 && !focused
    return { ...dot, focused, dimmed, color: colorOf(dot.id, focused) }
  }),
)

function midPoint(
  el: HTMLElement,
  side: 'source' | 'target',
  svgRect: DOMRect,
): { x: number; y: number } {
  const r = el.getBoundingClientRect()
  return {
    x: r.left - svgRect.left + (side === 'source' ? r.width : 0),
    y: r.top - svgRect.top + r.height / 2,
  }
}

// The x-coordinate for an anchor (collapsed-object fallback) position must
// come from the schema panel's own container edge, not from the anchor row
// itself — a row can be narrower than the panel (e.g. a scope checkbox
// shrinks the group toggle button), which used to land lines/dots on top of
// that checkbox instead of in the gutter between panels.
function panelEdgeX(fromEl: HTMLElement, side: 'source' | 'target', svgRect: DOMRect): number {
  const panelEl = fromEl.closest<HTMLElement>('[data-scroll-container]')
  if (!panelEl) return midPoint(fromEl, side, svgRect).x
  const panelRect = panelEl.getBoundingClientRect()
  return side === 'source' ? panelRect.right - svgRect.left : panelRect.left - svgRect.left
}

interface FieldPosition {
  x: number
  y: number
  // Set to the anchor's identifying key (e.g. "source:adres") when this
  // position was resolved via the collapsed-object fallback rather than the
  // field's own visible row. Two positions that both have an anchorKey mean
  // both endpoints of a mapping are hidden behind a collapsed object.
  anchorKey: string | null
}

// Every row and anchor a line can attach to, keyed by its data attributes;
// the first element in document order wins, as with querySelector(). Built
// once per recalculate() — which runs on every scroll event — so a
// recalculation scans the page once instead of once per line endpoint
// (Feature #195).
interface ElementIndex {
  fields: Map<string, HTMLElement>
  anchorFields: Map<string, HTMLElement>
  anchorGroups: Map<string, HTMLElement>
  anchorSpecs: Map<string, HTMLElement>
}

function indexBy(selector: string, keyOf: (el: HTMLElement) => string): Map<string, HTMLElement> {
  const map = new Map<string, HTMLElement>()
  for (const el of document.querySelectorAll<HTMLElement>(selector)) {
    const key = keyOf(el)
    if (!map.has(key)) map.set(key, el)
  }
  return map
}

function buildElementIndex(): ElementIndex {
  return {
    fields: indexBy('[data-field-id][data-field-side]', (el) => {
      return `${el.dataset.fieldSide}:${el.dataset.fieldId}`
    }),
    anchorFields: indexBy('[data-anchor-field]', (el) => el.dataset.anchorField!),
    anchorGroups: indexBy('[data-anchor-group]', (el) => el.dataset.anchorGroup!),
    anchorSpecs: indexBy('[data-anchor-spec]', (el) => el.dataset.anchorSpec!),
  }
}

function getFieldMidY(
  fieldId: string,
  side: 'source' | 'target',
  index: ElementIndex,
  svgRect: DOMRect,
): FieldPosition | null {
  const el = index.fields.get(`${side}:${fieldId}`)
  if (!el) return null

  const rect = el.getBoundingClientRect()

  // Field is visible, or not inside a collapsible panel — use it directly
  if (rect.height > 0 || !el.hasAttribute('data-field-in-group')) {
    return { ...midPoint(el, side, svgRect), anchorKey: null }
  }

  // Field is hidden inside a panel — try the parent field toggle anchor (subtree collapsed)
  const parentKey = el.getAttribute('data-child-of-field')
  if (parentKey) {
    const parentEl = index.anchorFields.get(parentKey)
    if (parentEl && parentEl.getBoundingClientRect().height > 0) {
      const anchorRect = parentEl.getBoundingClientRect()
      return {
        x: panelEdgeX(el, side, svgRect),
        y: anchorRect.top - svgRect.top + anchorRect.height / 2,
        anchorKey: parentKey,
      }
    }
  }

  // Fall back to the group header anchor (group collapsed)
  const groupKey = el.getAttribute('data-field-in-group')
  if (groupKey) {
    const groupEl = index.anchorGroups.get(groupKey)
    if (groupEl && groupEl.getBoundingClientRect().height > 0) {
      const anchorRect = groupEl.getBoundingClientRect()
      return {
        x: panelEdgeX(el, side, svgRect),
        y: anchorRect.top - svgRect.top + anchorRect.height / 2,
        anchorKey: groupKey,
      }
    }
  }

  // Fall back to the spec header anchor (whole target spec collapsed)
  const specKey = el.closest<HTMLElement>('[data-spec-section]')?.dataset.specSection
  const specEl = specKey ? index.anchorSpecs.get(specKey) : undefined
  if (specKey && specEl) {
    const anchorRect = specEl.getBoundingClientRect()
    if (anchorRect.height > 0) {
      return {
        x: panelEdgeX(el, side, svgRect),
        y: anchorRect.top - svgRect.top + anchorRect.height / 2,
        anchorKey: `spec:${specKey}`,
      }
    }
  }

  return null
}

// Traced AI suggestion (Feature #127) — computed the same way as mapping
// lines but rendered separately as a dashed line in a distinct colour.
// Returns null when the traced suggestion no longer resolves (e.g. it was
// accepted or rejected mid-render) so the temp line disappears cleanly.
//
// Scope-change-mid-trace is not handled here because it can't happen:
// `useSuggestionScope` only gates future `generateSuggestions()` calls; it
// never prunes the existing `suggestions`/`lowConfidenceSuggestions` arrays,
// so a traced suggestion stays resolvable across scope toggles.
function computeTraceLine(index: ElementIndex, svgRect: DOMRect): LineCoords | null {
  const traceId = tracedSuggestionId.value
  if (!traceId) return null
  const suggestion =
    aiSuggestions.value.find((s) => s.id === traceId) ??
    aiLowConfidenceSuggestions.value.find((s) => s.id === traceId)
  if (!suggestion) return null
  const start = getFieldMidY(suggestion.sourceFieldId, 'source', index, svgRect)
  const end = getFieldMidY(suggestion.targetFieldId, 'target', index, svgRect)
  if (!start || !end) return null
  return { id: traceId, x1: start.x, y1: start.y, x2: end.x, y2: end.y }
}

function recalculate() {
  if (!svgRef.value) return
  const svgRect = svgRef.value.getBoundingClientRect()
  const index = buildElementIndex()
  const result: LineCoords[] = []
  const dotsByKey = new Map<string, DotCoords>()
  const defaultValueDotsByKey = new Map<string, DefaultValueDotCoords>()

  for (const mapping of mappings.value) {
    if (mapping.sourceFieldId === null || mapping.targetFieldId === null) {
      // One-sided coupling — source-less (default value) or target-less
      // (alternative storage): a dot at its only field, never a line.
      const side: MappingSide = mapping.sourceFieldId === null ? 'target' : 'source'
      const fieldId = mapping.sourceFieldId ?? mapping.targetFieldId
      if (fieldId === null) continue
      const point = getFieldMidY(fieldId, side, index, svgRect)
      if (!point) continue
      const key = point.anchorKey ?? `${side}:${fieldId}`
      if (!defaultValueDotsByKey.has(key)) {
        defaultValueDotsByKey.set(key, { key, x: point.x, y: point.y, id: mapping.id, side })
      }
      continue
    }

    const start = getFieldMidY(mapping.sourceFieldId, 'source', index, svgRect)
    const end = getFieldMidY(mapping.targetFieldId, 'target', index, svgRect)
    if (!start || !end) continue

    // Both endpoints hidden behind a collapsed object: no line — replace
    // with (deduplicated) dots at each side's anchor instead.
    if (start.anchorKey && end.anchorKey) {
      if (!dotsByKey.has(start.anchorKey)) {
        dotsByKey.set(start.anchorKey, { key: start.anchorKey, x: start.x, y: start.y })
      }
      if (!dotsByKey.has(end.anchorKey)) {
        dotsByKey.set(end.anchorKey, {
          key: end.anchorKey,
          x: end.x,
          y: end.y,
          color: specColors.value.get(mapping.id),
        })
      }
      continue
    }

    // Exactly one side collapsed (or neither) — unchanged behavior: draw
    // the line, converging at the collapsed side's anchor if applicable.
    result.push({ id: mapping.id, x1: start.x, y1: start.y, x2: end.x, y2: end.y })
  }

  lines.value = result
  dots.value = Array.from(dotsByKey.values())
  defaultValueDots.value = Array.from(defaultValueDotsByKey.values())
  traceLine.value = computeTraceLine(index, svgRect)
}

const tracePath = computed(() => (traceLine.value ? bezierPath(traceLine.value) : null))

watch(mappings, () => nextTick(recalculate), { deep: true })
watch(tracedSuggestionId, () => nextTick(recalculate))
watch(traceSelectionNonce, () => nextTick(recalculate))
// Bug #160: if a schema loads slower than the mappings themselves (e.g. a
// slow OpenAPI fetch), the field rows for an existing mapping don't exist in
// the DOM yet when recalculate() first runs on mount — nothing drew them
// until an unrelated scroll/resize happened to trigger a re-run. Reacting to
// the schema itself finishing its load closes that gap.
watch(
  () => props.sourceSchema,
  () => nextTick(recalculate),
)
watch(
  () => props.targetSchema,
  () => nextTick(recalculate),
)

let scrollParent: HTMLElement | null = null

onMounted(() => {
  scrollParent = svgRef.value?.parentElement ?? null
  scrollParent?.addEventListener('scroll', recalculate, { capture: true, passive: true })
  recalculate()
  window.addEventListener('resize', recalculate)
  window.addEventListener('schema-panel-toggle', recalculate)
})

onUnmounted(() => {
  scrollParent?.removeEventListener('scroll', recalculate, { capture: true })
  window.removeEventListener('resize', recalculate)
  window.removeEventListener('schema-panel-toggle', recalculate)
})
</script>

<template>
  <!--
    SVG is pointer-events:none so it doesn't block field row clicks.
    Individual line groups override to pointer-events:auto for hover/click.
  -->
  <svg
    ref="svgRef"
    class="absolute inset-0 w-full h-full pointer-events-none"
    aria-hidden="true"
    data-testid="connection-lines-svg"
  >
    <g
      v-for="line in linesWithMeta"
      :key="line.id"
      style="pointer-events: auto; cursor: pointer"
      data-testid="connection-line-group"
      :data-dimmed="line.dimmed"
      @mouseenter="mappingsStore.hoverMapping(line.id)"
      @mouseleave="mappingsStore.leaveHover()"
      @click.stop="mappingsStore.selectMapping(line.id)"
    >
      <!-- Wider invisible hit area so thin lines are easy to hover and click -->
      <path :d="line.path" fill="none" stroke="transparent" stroke-width="16" />

      <!-- Visible line -->
      <path
        :d="line.path"
        fill="none"
        :stroke="line.color"
        :stroke-width="line.focused ? 3 : 2"
        :stroke-opacity="line.focused ? 1 : line.dimmed ? 0.15 : 0.7"
        data-testid="connection-path"
      />

      <!-- Endpoint dots -->
      <circle
        :cx="line.x1"
        :cy="line.y1"
        r="4"
        :fill="line.color"
        :fill-opacity="line.focused ? 1 : line.dimmed ? 0.15 : 0.7"
      />
      <circle
        :cx="line.x2"
        :cy="line.y2"
        r="4"
        :fill="line.color"
        :fill-opacity="line.focused ? 1 : line.dimmed ? 0.15 : 0.7"
      />
    </g>

    <!-- Temporary trace line for an AI suggestion under review (Feature #127).
         Dashed AND a distinct colour so it cannot be mistaken for a confirmed
         mapping. Rendered after the regular lines so it stays on top. -->
    <g
      v-if="traceLine && tracePath"
      style="pointer-events: none"
      data-testid="suggestion-trace-line"
    >
      <path
        :d="tracePath"
        fill="none"
        stroke="#f59e0b"
        stroke-width="2"
        stroke-dasharray="6 4"
        stroke-opacity="0.9"
        data-testid="suggestion-trace-path"
      />
      <circle :cx="traceLine.x1" :cy="traceLine.y1" r="4" fill="#f59e0b" fill-opacity="0.9" />
      <circle :cx="traceLine.x2" :cy="traceLine.y2" r="4" fill="#f59e0b" fill-opacity="0.9" />
    </g>

    <!-- One dot per collapsed object that has a mapped field whose
         counterpart is also hidden behind a collapsed object on the other
         side — replaces what would otherwise be a line with no visible
         open endpoint on either end. -->
    <circle
      v-for="dot in dots"
      :key="dot.key"
      :cx="dot.x"
      :cy="dot.y"
      r="4"
      :fill="dot.color ?? DEFAULT_COLOR"
      data-testid="collapsed-mapping-dot"
    />

    <!-- One dot per source-less ("default-value") coupling's target field
         (Feature #163) — same blue as a regular connection's dot, since it's
         still a real, resolved-or-resolvable coupling, just one-sided.
         Clickable/hoverable the same way a connection line is — it's this
         coupling's only presence on the canvas. -->
    <g
      v-for="dot in defaultValueDotsWithMeta"
      :key="dot.key"
      style="pointer-events: auto; cursor: pointer"
      data-testid="default-value-dot-group"
      :data-dot-side="dot.side"
      :data-dimmed="dot.dimmed"
      @mouseenter="mappingsStore.hoverMapping(dot.id)"
      @mouseleave="mappingsStore.leaveHover()"
      @click.stop="mappingsStore.selectMapping(dot.id)"
    >
      <!-- Wider invisible hit area so the dot is easy to hover and click -->
      <circle :cx="dot.x" :cy="dot.y" r="10" fill="transparent" />
      <circle
        :cx="dot.x"
        :cy="dot.y"
        r="4"
        :fill="dot.color"
        :fill-opacity="dot.focused ? 1 : dot.dimmed ? 0.15 : 0.7"
        data-testid="default-value-dot"
      />
    </g>
  </svg>
</template>
