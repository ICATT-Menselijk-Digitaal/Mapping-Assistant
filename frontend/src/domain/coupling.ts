import type { SchemaField } from '@/types'
import type { FieldMapping, MismatchType, TransformationRule } from '@/types/mapping'
import { supportsCast } from '@/utils/mismatchExpressions'
import { supportsStaticValue } from '@/utils/validateStaticValue'

export type MappingSide = 'source' | 'target'

export type ValidationStatus = 'compatible' | 'constrained' | 'incompatible'

export interface FieldPairAnalysis {
  status: ValidationStatus
  mismatches: MismatchType[]
}

// Type pairs that cannot be reconciled with any transformation rule — the
// coupling must be remade or rejected.
const INCOMPATIBLE_PAIRS = new Set([
  'object-string',
  'object-number',
  'object-boolean',
  'object-date',
  'object-array',
  'array-string',
  'array-number',
  'array-boolean',
  'array-date',
  'array-object',
  'string-object',
  'number-object',
  'boolean-object',
  'date-object',
  'string-array',
  'number-array',
  'boolean-array',
  'date-array',
  'boolean-date',
  'date-boolean',
])

// Type pairs where the cross-type coercion is treated as implicit — no
// user-visible mismatch is raised, and no transformation rule is required.
const CASTABLE_PAIRS = new Set(['number-string'])

function isIncompatible(source: SchemaField, target: SchemaField): boolean {
  return INCOMPATIBLE_PAIRS.has(`${source.dataType}-${target.dataType}`)
}

/**
 * True when the target only accepts fixed values and the source can hold
 * something else. Only a person knows which value means what, so converting the
 * type (true → "true") would give a value that fits the type but is refused.
 */
function needsValueTranslation(source: SchemaField, target: SchemaField): boolean {
  if (!target.enumValues || target.dataType === 'boolean') return false
  const sourceValues =
    source.enumValues ?? (source.dataType === 'boolean' ? ['true', 'false'] : undefined)
  return !sourceValues?.every((value) => target.enumValues!.includes(value))
}

function detectMismatches(source: SchemaField, target: SchemaField): MismatchType[] {
  const mismatches: MismatchType[] = []
  const key = `${source.dataType}-${target.dataType}`

  if (!source.required && target.required) {
    mismatches.push('default')
  }

  // Replaces the problems below: shortening or converting a value doesn't turn
  // it into one the target accepts.
  if (needsValueTranslation(source, target)) {
    return ['enum', ...mismatches]
  }

  if (
    source.dataType === 'string' &&
    target.dataType === 'string' &&
    target.maxLength !== undefined &&
    (source.maxLength === undefined || source.maxLength > target.maxLength)
  ) {
    mismatches.unshift('truncate')
  }

  if (source.dataType !== target.dataType && !CASTABLE_PAIRS.has(key)) {
    mismatches.push('cast')
  }

  // Only when both notations are known: an older export without a spec doesn't
  // say, and two ISO dates need no conversion by default.
  if (
    source.dateNotation !== undefined &&
    target.dateNotation !== undefined &&
    source.dateNotation !== target.dateNotation
  ) {
    mismatches.push('date-format')
  }

  return mismatches
}

/**
 * Answer three questions about a source→target field pair in one call:
 * whether the pair can be mapped at all (`status: 'incompatible'`), whether
 * mapping it needs at least one transformation rule (`status: 'constrained'`
 * with a non-empty `mismatches` list), or whether it's a plain pass-through
 * (`status: 'compatible'`, empty `mismatches`).
 *
 * `status` is derived from `mismatches` rather than computed alongside them —
 * the earlier split (validationStatus + transformationCompletion) could return
 * `'compatible'` for date→date while also reporting a `date-format` mismatch,
 * a contradiction consumers had to reconcile themselves.
 */
export function analyze(source: SchemaField, target: SchemaField): FieldPairAnalysis {
  if (isIncompatible(source, target)) {
    return { status: 'incompatible', mismatches: [] }
  }
  // `unknown` is a parse failure, not a user-fixable transformation — mark
  // the pair as constrained but emit no mismatch card.
  if (source.dataType === 'unknown' || target.dataType === 'unknown') {
    return { status: 'constrained', mismatches: [] }
  }
  const mismatches = detectMismatches(source, target)
  const status: ValidationStatus = mismatches.length === 0 ? 'compatible' : 'constrained'
  return { status, mismatches }
}

/**
 * The persistent analysis for a source-less ("default-value") coupling: a
 * single `missing-source` mismatch that behaves nothing like a type/length
 * clash — it's always present (there will never be a source field to
 * reconcile against) and resolved the same way every other mismatch is: a
 * transformation rule tagged `resolvesMismatch: 'missing-source'` (added via
 * the "Oplossen" dialog's typed static value), or manual acknowledgement.
 */
export const DEFAULT_VALUE_REQUIRED_ANALYSIS: FieldPairAnalysis = {
  status: 'constrained',
  mismatches: ['missing-source'],
}

/**
 * The persistent analysis for a target-less ("alternative-storage") coupling
 * (Feature #194): a single `missing-target` mismatch, the mirror image of
 * `DEFAULT_VALUE_REQUIRED_ANALYSIS`. Resolved only by the transformation rule
 * naming the alternative storage — the UI offers no manual acknowledgement,
 * because a coupling without a name would export with no destination.
 */
export const ALTERNATIVE_STORAGE_REQUIRED_ANALYSIS: FieldPairAnalysis = {
  status: 'constrained',
  mismatches: ['missing-target'],
}

export const MISMATCH_LABELS: Record<MismatchType, string> = {
  truncate: 'Maximale lengte overschreden',
  default: 'Bronveld is optioneel, doelveld is verplicht',
  cast: 'Type conversie vereist',
  'date-format': 'Eén veld heeft een tijd, het andere niet',
  enum: 'Doelveld accepteert alleen vaste waarden',
  'missing-source': 'Standaardwaarde vereist, geen bronveld beschikbaar',
  'missing-target': 'Alternatieve opslag vereist, geen doelveld beschikbaar',
}

/** The label of a rule that has no better description than its own expression. */
export function expressionLabel(expression: string): string {
  return expression.length > 40 ? `${expression.slice(0, 37)}...` : expression
}

/**
 * What to call a rule in the UI. The label of an own expression is a cut-off
 * copy of that expression, which is shown in full anyway.
 */
export function ruleTitle(rule: Pick<TransformationRule, 'label' | 'expression'>): string {
  return rule.label === expressionLabel(rule.expression) ? 'Eigen expressie' : rule.label
}

/** The coupling's expressions; a storage name (missing-target) isn't one. */
export function expressionRules(
  mapping: Pick<FieldMapping, 'transformations'>,
): TransformationRule[] {
  return mapping.transformations.filter((r) => r.resolvesMismatch !== 'missing-target')
}

/**
 * True for a coupling from before the one-expression rule that still has
 * several. How they combine was never defined, so the user has to pick one.
 */
export function hasMultipleExpressions(mapping: Pick<FieldMapping, 'transformations'>): boolean {
  return expressionRules(mapping).length > 1
}

/** The rule fields that say it resolves all of `types`. */
export function claimMismatches(
  types: readonly MismatchType[],
): Pick<TransformationRule, 'resolvesMismatch' | 'alsoResolves'> {
  const [first, ...rest] = types
  return { resolvesMismatch: first, alsoResolves: rest.length > 0 ? rest : undefined }
}

/** Every problem `rule` resolves. */
export function resolvedMismatches(
  rule: Pick<TransformationRule, 'resolvesMismatch' | 'alsoResolves'>,
): MismatchType[] {
  return rule.resolvesMismatch ? [rule.resolvesMismatch, ...(rule.alsoResolves ?? [])] : []
}

/**
 * Whether MAP can write a correct rule for this problem itself, so the UI may
 * offer "Oplossen". When it can't, AI or an own expression is the way out.
 */
export function canSolveAutomatically(
  type: MismatchType,
  source: SchemaField | null,
  target: SchemaField | null,
  mapping: Pick<FieldMapping, 'transformations' | 'manuallyResolvedMismatches'>,
): boolean {
  switch (type) {
    case 'enum':
      return false
    case 'missing-target':
      return source !== null
    case 'missing-source':
      return target !== null && supportsStaticValue(target.dataType)
    case 'truncate':
      return source !== null && target !== null
    case 'cast':
      return source !== null && target !== null && supportsCast(source.dataType, target.dataType)
    case 'default':
      // A default alone would pass on the unconverted source value, so the
      // conversion must be possible too (or already be taken care of).
      return (
        source !== null &&
        target !== null &&
        supportsStaticValue(target.dataType) &&
        (!needsValueTranslation(source, target) ||
          isMismatchResolved('enum', mapping) ||
          !!mapping.manuallyResolvedMismatches?.includes('enum')) &&
        (!detectMismatches(source, target).includes('cast') ||
          supportsCast(source.dataType, target.dataType) ||
          isMismatchResolved('cast', mapping))
      )
    case 'date-format':
      return source !== null && target !== null
  }
}

/**
 * Whether `type` is resolved *automatically* — by a transformation rule with
 * a non-empty expression that claims it. An AI rule or own expression claims
 * a problem only when the user says so on saving: MAP can't tell what a
 * freeform expression does (Feature #163 AC: adding one to a source-less
 * coupling does not by itself resolve the problem).
 *
 * Deliberately excludes manual acknowledgement: callers that need full
 * resolution semantics (automatic OR manual) use `isResolved`. The
 * automatic-only signal lets the UI keep showing an "undo" control after a
 * manual resolution, instead of hiding it the moment the mismatch reads as
 * resolved.
 */
export function isMismatchResolved(
  type: MismatchType,
  mapping: Pick<FieldMapping, 'transformations'>,
): boolean {
  return mapping.transformations.some(
    (r) => resolvedMismatches(r).includes(type) && r.expression.trim() !== '',
  )
}

/**
 * True when every mismatch surfaced by `analyze` (or
 * `DEFAULT_VALUE_REQUIRED_ANALYSIS` for a source-less coupling) is resolved
 * on `mapping` — automatically or by manual acknowledgement. An incompatible
 * pair is never resolved — no rule reconciles a fundamental type clash. Nor is
 * a coupling with several expressions: it isn't clear which one applies.
 */
export function isResolved(
  analysis: FieldPairAnalysis,
  mapping: Pick<FieldMapping, 'transformations' | 'manuallyResolvedMismatches'>,
): boolean {
  if (analysis.status === 'incompatible' || hasMultipleExpressions(mapping)) return false
  const manuallyResolved = mapping.manuallyResolvedMismatches ?? []
  return analysis.mismatches.every(
    (type) => isMismatchResolved(type, mapping) || manuallyResolved.includes(type),
  )
}
