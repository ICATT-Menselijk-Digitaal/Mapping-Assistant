/**
 * Pure, immutable operations on a list of field mappings.
 *
 * This is the single home for mapping business rules (id generation, dedupe,
 * rule edits, restore/orphan detection). The mappings store and the non-setup
 * callers (AI accept/reject, import) apply these same functions, so behaviour
 * can't drift between the paths.
 *
 * Never mutates its input. Returns a NEW array when something actually changes
 * (so the vue-query cache gets a fresh reference and reactivity fires), and the
 * SAME input reference on a no-op (e.g. an unknown id) so callers can skip the
 * write — avoiding a spurious dirty flag, persist, and dirty-gated sync conflict.
 */
import type {
  ExpressionSolution,
  FieldMapping,
  MismatchType,
  TransformationRule,
} from '@/types/mapping'
import type { Schema } from '@/domain/schema'
import { qualifiedFieldId, splitFieldId } from '@/domain/targetSpecs'
import type { ExportedFieldMapping } from '@/utils/exportSerializer'
import { formatAmsterdamTime } from '@/utils/amsterdamTime'
import {
  buildDefaultValue,
  buildOnTopOf,
  buildSolutionExpression,
  buildSolutionLabel,
  buildWithFallback,
} from '@/utils/mismatchExpressions'
import {
  claimMismatches,
  expressionRules,
  MISMATCH_LABELS,
  resolvedMismatches,
  ruleTitle,
} from '@/domain/coupling'

export interface CreateMappingInput {
  sourceFieldId: string
  targetFieldId: string
}

export function makeMapping(input: CreateMappingInput): FieldMapping {
  return {
    id: crypto.randomUUID(),
    sourceFieldId: input.sourceFieldId,
    targetFieldId: input.targetFieldId,
    transformations: [],
    status: 'confirmed',
  }
}

/** True when `targetFieldId` already carries any coupling — source-bound or source-less. */
export function hasCouplingForTarget(
  list: readonly FieldMapping[],
  targetFieldId: string,
): boolean {
  return list.some((m) => m.targetFieldId === targetFieldId)
}

/** True when `sourceFieldId` already carries any coupling — regular or alternative-storage. */
export function hasCouplingForSource(
  list: readonly FieldMapping[],
  sourceFieldId: string,
): boolean {
  return list.some((m) => m.sourceFieldId === sourceFieldId)
}

/** True when `sourceFieldId` goes to alternative storage (a target-less coupling). */
export function hasAlternativeStorageCoupling(
  list: readonly FieldMapping[],
  sourceFieldId: string,
): boolean {
  return list.some((m) => m.sourceFieldId === sourceFieldId && m.targetFieldId === null)
}

/**
 * Append a new mapping unless the target field already carries any coupling —
 * a target is covered by at most one `FieldMapping` at a time (PR #189
 * review: this used to dedupe only on the exact source+target pair, which let
 * two different sources both map to the same target, or a source-bound
 * mapping silently coexist with an already-resolved default-value coupling).
 * Replacing an existing coupling with a new one is a UI-level decision
 * (`MappingCanvas`'s replace-confirmation) — this function only enforces that
 * "at most one" never gets silently violated, regardless of caller.
 */
export function addMapping(
  list: readonly FieldMapping[],
  input: CreateMappingInput,
): { list: FieldMapping[]; created: FieldMapping | null } {
  // Alternative storage and regular couplings exclude each other on one source
  // field (Feature #194) — same "UI decides, domain enforces" split as above.
  if (
    hasCouplingForTarget(list, input.targetFieldId) ||
    hasAlternativeStorageCoupling(list, input.sourceFieldId)
  ) {
    return { list: list as FieldMapping[], created: null }
  }
  const created = makeMapping(input)
  return { list: [...list, created], created }
}

export interface CreateDefaultValueCouplingInput {
  targetFieldId: string
}

/** A source-less coupling: a target field with no source, pending a default value or expression. */
export function makeDefaultValueCoupling(input: CreateDefaultValueCouplingInput): FieldMapping {
  return {
    id: crypto.randomUUID(),
    sourceFieldId: null,
    targetFieldId: input.targetFieldId,
    transformations: [],
    status: 'confirmed',
  }
}

/**
 * Append a new source-less coupling unless the target field already carries
 * any coupling — source-bound or source-less (Feature #163 edge case:
 * double-clicking an already-mapped target performs normal selection
 * instead).
 */
export function addDefaultValueCoupling(
  list: readonly FieldMapping[],
  input: CreateDefaultValueCouplingInput,
): { list: FieldMapping[]; created: FieldMapping | null } {
  if (hasCouplingForTarget(list, input.targetFieldId)) {
    return { list: list as FieldMapping[], created: null }
  }
  const created = makeDefaultValueCoupling(input)
  return { list: [...list, created], created }
}

export interface CreateAlternativeStorageCouplingInput {
  sourceFieldId: string
}

/** A target-less coupling: a source field going to alternative storage, pending a name. */
export function makeAlternativeStorageCoupling(
  input: CreateAlternativeStorageCouplingInput,
): FieldMapping {
  return {
    id: crypto.randomUUID(),
    sourceFieldId: input.sourceFieldId,
    targetFieldId: null,
    transformations: [],
    status: 'confirmed',
  }
}

/**
 * Append a new target-less coupling unless the source field already carries
 * any coupling (Feature #194: double-clicking an already-coupled source
 * performs normal selection instead).
 */
export function addAlternativeStorageCoupling(
  list: readonly FieldMapping[],
  input: CreateAlternativeStorageCouplingInput,
): { list: FieldMapping[]; created: FieldMapping | null } {
  if (hasCouplingForSource(list, input.sourceFieldId)) {
    return { list: list as FieldMapping[], created: null }
  }
  const created = makeAlternativeStorageCoupling(input)
  return { list: [...list, created], created }
}

/**
 * The rule naming where a target-less coupling's value goes. Its expression
 * is the source path itself — the value passes through unchanged — which is
 * valid JSONata and satisfies `isMismatchResolved`'s non-empty check.
 */
export function makeAlternativeStorageRule(
  sourcePath: string,
  name: string,
): Omit<TransformationRule, 'id'> {
  const solutionParams = { type: 'alternative-storage' as const, name }
  return {
    expression: sourcePath,
    label: buildSolutionLabel(solutionParams),
    source: 'mismatch-solution',
    resolvesMismatch: 'missing-target',
    solutionParams,
  }
}

/** The alternative storage name configured on `mapping`, if any. */
export function alternativeStorageName(
  mapping: Pick<FieldMapping, 'transformations'>,
): string | undefined {
  for (const rule of mapping.transformations) {
    if (rule.solutionParams?.type === 'alternative-storage') return rule.solutionParams.name
  }
  return undefined
}

/**
 * Name (or rename) where a target-less coupling's value goes. Replaces any
 * earlier alternative-storage rule so a coupling holds at most one. A blank
 * name is a no-op.
 */
export function setAlternativeStorage(
  list: readonly FieldMapping[],
  mappingId: string,
  sourcePath: string,
  name: string,
): FieldMapping[] {
  const trimmed = name.trim()
  if (trimmed === '' || !list.some((m) => m.id === mappingId)) return list as FieldMapping[]
  const rule = { ...makeAlternativeStorageRule(sourcePath, trimmed), id: crypto.randomUUID() }
  return list.map((m) =>
    m.id === mappingId
      ? {
          ...m,
          transformations: [
            ...m.transformations.filter((r) => r.resolvesMismatch !== 'missing-target'),
            rule,
          ],
        }
      : m,
  )
}

/**
 * The distinct alternative storage names in use, sorted — the suggestions
 * for a new name. Derived from the couplings themselves (no saved list, see
 * the decision record for #194), so a name drops out once nothing uses it.
 */
export function usedAlternativeStorageNames(
  list: readonly FieldMapping[],
  excludeMappingId?: string,
): string[] {
  const names = new Set<string>()
  for (const m of list) {
    if (m.id === excludeMappingId) continue
    const name = alternativeStorageName(m)
    if (name !== undefined) names.add(name)
  }
  return [...names].sort((a, b) => a.localeCompare(b))
}

/**
 * The name in use that `entered` matches except for casing (`pdf` vs `PDF`),
 * if any — so the UI can warn before a near-duplicate is saved. An exact
 * match is not a variant.
 */
export function findCasingVariant(entered: string, used: readonly string[]): string | undefined {
  const trimmed = entered.trim()
  if (used.includes(trimmed)) return undefined
  const lower = trimmed.toLowerCase()
  return used.find((name) => name.toLowerCase() === lower)
}

export function removeMapping(list: readonly FieldMapping[], id: string): FieldMapping[] {
  if (!list.some((m) => m.id === id)) return list as FieldMapping[]
  return list.filter((m) => m.id !== id)
}

/** Remove every coupling to a field of the given target spec. */
export function removeMappingsOfSpec(
  list: readonly FieldMapping[],
  specId: string,
): FieldMapping[] {
  const kept = list.filter(
    (m) => m.targetFieldId === null || splitFieldId(m.targetFieldId).specId !== specId,
  )
  return kept.length === list.length ? (list as FieldMapping[]) : kept
}

/** Remove every coupling with a source field; default-value couplings have none and stay. */
export function removeMappingsOfSource(list: readonly FieldMapping[]): FieldMapping[] {
  const kept = list.filter((m) => m.sourceFieldId === null)
  return kept.length === list.length ? (list as FieldMapping[]) : kept
}

/**
 * Set the coupling's expression, replacing the one it had: a coupling has one
 * expression. The name of an alternative storage is no expression and stays.
 */
export function setRule(
  list: readonly FieldMapping[],
  mappingId: string,
  rule: Omit<TransformationRule, 'id'>,
): FieldMapping[] {
  if (!list.some((m) => m.id === mappingId)) return list as FieldMapping[]
  return list.map((m) =>
    m.id === mappingId
      ? {
          ...m,
          transformations: [
            ...m.transformations.filter((r) => r.resolvesMismatch === 'missing-target'),
            { ...rule, id: crypto.randomUUID() },
          ],
        }
      : m,
  )
}

/** Keep one of several expressions on an older coupling and drop the others. */
export function keepRule(
  list: readonly FieldMapping[],
  mappingId: string,
  ruleId: string,
): FieldMapping[] {
  const rule = list.find((m) => m.id === mappingId)?.transformations.find((r) => r.id === ruleId)
  return rule ? setRule(list, mappingId, rule) : (list as FieldMapping[])
}

const SOLVES: Record<ExpressionSolution['type'], MismatchType> = {
  truncate: 'truncate',
  default: 'default',
  cast: 'cast',
  'date-format': 'date-format',
  'static-value': 'missing-source',
}

/**
 * Work the solution from an "Oplossen" dialog into the coupling's one
 * expression, on top of what that already does. A no-op while the user still
 * has to pick between several expressions.
 */
export function addSolution(
  list: readonly FieldMapping[],
  mappingId: string,
  params: ExpressionSolution,
  sourcePath?: string,
): FieldMapping[] {
  const mapping = list.find((m) => m.id === mappingId)
  if (!mapping) return list as FieldMapping[]
  const [current, ...others] = expressionRules(mapping)
  if (others.length > 0) return list as FieldMapping[]

  const type = SOLVES[params.type]
  const expression = buildSolutionExpression(params, sourcePath)
  const label = buildSolutionLabel(params)
  // A static value ignores any input, so there is nothing to build on.
  if (!current || type === 'missing-source') {
    return setRule(list, mappingId, {
      expression,
      label,
      source: 'mismatch-solution',
      resolvesMismatch: type,
      solutionParams: params,
    })
  }

  const solved = resolvedMismatches(current)
  const isOnlyDefault =
    current.source === 'mismatch-solution' && solved.length === 1 && solved[0] === 'default'
  const currentLabel = ruleTitle(current)
  // A default already has the target's type, so a conversion goes before it.
  const merged =
    params.type === 'default'
      ? {
          expression: buildWithFallback(current.expression, buildDefaultValue(params)),
          label: `${currentLabel} + ${label}`,
        }
      : isOnlyDefault
        ? {
            expression: buildWithFallback(
              expression,
              // An imported rule has no params; its whole expression ends in the default too.
              current.solutionParams?.type === 'default'
                ? buildDefaultValue(current.solutionParams)
                : `(${current.expression})`,
            ),
            label: `${label} + ${currentLabel}`,
          }
        : {
            expression: buildOnTopOf(current.expression, params),
            label: `${currentLabel} + ${label}`,
          }
  return setRule(list, mappingId, {
    ...merged,
    source: current.source,
    aiExplanation: current.aiExplanation,
    ...claimMismatches([...solved, type]),
  })
}

export function removeRule(
  list: readonly FieldMapping[],
  mappingId: string,
  ruleId: string,
): FieldMapping[] {
  const mapping = list.find((m) => m.id === mappingId)
  if (!mapping || !mapping.transformations.some((r) => r.id === ruleId)) {
    return list as FieldMapping[]
  }
  return list.map((m) =>
    m.id === mappingId
      ? { ...m, transformations: m.transformations.filter((r) => r.id !== ruleId) }
      : m,
  )
}

export function updateRule(
  list: readonly FieldMapping[],
  mappingId: string,
  ruleId: string,
  updates: Partial<TransformationRule>,
): FieldMapping[] {
  const { id: _id, ...safeUpdates } = updates as TransformationRule
  const mapping = list.find((m) => m.id === mappingId)
  if (!mapping || !mapping.transformations.some((r) => r.id === ruleId)) {
    return list as FieldMapping[]
  }
  return list.map((m) => {
    if (m.id !== mappingId) return m
    return {
      ...m,
      transformations: m.transformations.map((r) =>
        r.id === ruleId ? { ...r, ...safeUpdates } : r,
      ),
    }
  })
}

export const MAX_COMMENT_LENGTH = 1000

/** Set (or overwrite) a mapping's comment, refreshing its timestamp. */
export function setComment(
  list: readonly FieldMapping[],
  mappingId: string,
  comment: string,
): FieldMapping[] {
  if (!list.some((m) => m.id === mappingId)) return list as FieldMapping[]
  const trimmed = comment.slice(0, MAX_COMMENT_LENGTH)
  return list.map((m) =>
    m.id === mappingId ? { ...m, comment: trimmed, commentedAt: formatAmsterdamTime() } : m,
  )
}

export function removeComment(list: readonly FieldMapping[], mappingId: string): FieldMapping[] {
  const mapping = list.find((m) => m.id === mappingId)
  if (!mapping || mapping.comment === undefined) return list as FieldMapping[]
  return list.map((m) => {
    if (m.id !== mappingId) return m
    const { comment: _comment, commentedAt: _commentedAt, ...rest } = m
    return rest
  })
}

export function toggleMismatch(
  list: readonly FieldMapping[],
  mappingId: string,
  type: MismatchType,
): FieldMapping[] {
  if (!list.some((m) => m.id === mappingId)) return list as FieldMapping[]
  return list.map((m) => {
    if (m.id !== mappingId) return m
    const current = m.manuallyResolvedMismatches ?? []
    const next = current.includes(type) ? current.filter((t) => t !== type) : [...current, type]
    return { ...m, manuallyResolvedMismatches: next }
  })
}

/**
 * The user's marks from an export. Unknown names can come from a hand-edited
 * file; a missing storage can't be marked as solved (without a name the export has no destination).
 */
function readManuallyResolved(value: unknown): MismatchType[] {
  if (!Array.isArray(value)) return []
  return (Object.keys(MISMATCH_LABELS) as MismatchType[]).filter(
    (type) => type !== 'missing-target' && value.includes(type),
  )
}

/**
 * Rebuild the mapping list from an imported export payload. A mapping is
 * flagged `orphaned` when its source or target path no longer resolves against
 * the (freshly imported) schemas. New ids are minted for mappings and rules.
 */
export function restoreMappings(
  exported: readonly ExportedFieldMapping[],
  sourceSchema: Schema,
  targetSchema: Schema,
): FieldMapping[] {
  return exported.map((m) => {
    const targetFieldId =
      m.targetField !== null && m.targetSchemaId !== undefined
        ? qualifiedFieldId(m.targetSchemaId, m.targetField)
        : m.targetField
    // A source-less coupling (m.sourceField === null) is never orphaned on
    // its source side, nor a target-less one on its target side — there was
    // never a field to lose. Neither side at all can only come from a
    // hand-edited file: keep it, but surface it as orphaned.
    const orphaned =
      (m.sourceField === null && m.targetField === null) ||
      (m.sourceField !== null && !sourceSchema.has(m.sourceField)) ||
      (targetFieldId !== null && !targetSchema.has(targetFieldId))
    const transformations = m.transformations.map((t) => ({ ...t, id: crypto.randomUUID() }))
    // The alternative storage name travels as its own export field, not as a
    // rule — rebuild the rule here (Feature #194).
    if (m.alternativeStorage !== undefined && m.sourceField !== null) {
      transformations.push({
        ...makeAlternativeStorageRule(m.sourceField, m.alternativeStorage),
        id: crypto.randomUUID(),
      })
    }
    const mapping: FieldMapping = {
      id: crypto.randomUUID(),
      sourceFieldId: m.sourceField,
      targetFieldId,
      transformations,
      status: 'confirmed',
    }
    if (orphaned) mapping.orphaned = true
    const manuallyResolved = readManuallyResolved(m.manuallyResolved)
    if (manuallyResolved.length > 0) mapping.manuallyResolvedMismatches = manuallyResolved
    if (m.comment !== undefined) mapping.comment = m.comment
    if (m.commentedAt !== undefined) mapping.commentedAt = m.commentedAt
    return mapping
  })
}
