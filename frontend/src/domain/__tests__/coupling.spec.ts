import { describe, it, expect } from 'vitest'
import {
  analyze,
  isMismatchResolved,
  isResolved,
  ALTERNATIVE_STORAGE_REQUIRED_ANALYSIS,
  DEFAULT_VALUE_REQUIRED_ANALYSIS,
} from '../coupling'
import { makeAlternativeStorageRule } from '../mappingOps'
import type { SchemaField } from '@/types'
import type { FieldMapping, MismatchType, TransformationRule } from '@/types/mapping'

function field(overrides: Partial<SchemaField> = {}): SchemaField {
  return {
    id: 'f1',
    name: 'field',
    path: 'field',
    dataType: 'string',
    required: false,
    ...overrides,
  }
}

function rule(overrides: Partial<TransformationRule>): TransformationRule {
  return { id: 'r', expression: '$', label: 'x', source: 'manual', ...overrides }
}

function mapping(
  transformations: TransformationRule[] = [],
  overrides: Partial<FieldMapping> = {},
): FieldMapping {
  return {
    id: '1',
    sourceFieldId: 'src',
    targetFieldId: 'tgt',
    transformations,
    status: 'confirmed',
    ...overrides,
  }
}

describe('analyze — status', () => {
  it('returns compatible for same-type fields with no constraint mismatch', () => {
    expect(analyze(field({ dataType: 'string' }), field({ dataType: 'string' })).status).toBe(
      'compatible',
    )
  })

  it('returns compatible for a castable pair (number → string)', () => {
    expect(analyze(field({ dataType: 'number' }), field({ dataType: 'string' })).status).toBe(
      'compatible',
    )
  })

  it('returns constrained when source maxLength exceeds target maxLength', () => {
    const result = analyze(
      field({ dataType: 'string', maxLength: 100 }),
      field({ dataType: 'string', maxLength: 50 }),
    )
    expect(result.status).toBe('constrained')
  })

  it('returns compatible when target maxLength is undefined', () => {
    const result = analyze(
      field({ dataType: 'string', maxLength: 100 }),
      field({ dataType: 'string' }),
    )
    expect(result.status).toBe('compatible')
  })

  it('returns constrained when source type is unknown', () => {
    expect(analyze(field({ dataType: 'unknown' }), field({ dataType: 'string' })).status).toBe(
      'constrained',
    )
  })

  it('returns constrained when target type is unknown', () => {
    expect(analyze(field({ dataType: 'string' }), field({ dataType: 'unknown' })).status).toBe(
      'constrained',
    )
  })

  it('returns incompatible for object → string', () => {
    expect(analyze(field({ dataType: 'object' }), field({ dataType: 'string' })).status).toBe(
      'incompatible',
    )
  })

  it('returns incompatible for array → number', () => {
    expect(analyze(field({ dataType: 'array' }), field({ dataType: 'number' })).status).toBe(
      'incompatible',
    )
  })

  it('returns incompatible for boolean → date', () => {
    expect(analyze(field({ dataType: 'boolean' }), field({ dataType: 'date' })).status).toBe(
      'incompatible',
    )
  })

  it('returns compatible for date → date (both are ISO by construction)', () => {
    // The old split conflated "both are dates" with "formats differ" and
    // unconditionally raised a date-format mismatch. SchemaField only knows
    // the type is a date (derived from OpenAPI `format: date` / `date-time`),
    // not the concrete format string — so with no evidence of a mismatch,
    // the pair is compatible.
    expect(analyze(field({ dataType: 'date' }), field({ dataType: 'date' })).status).toBe(
      'compatible',
    )
  })
})

describe('analyze — mismatches', () => {
  it('returns no mismatches for compatible same-type fields', () => {
    expect(analyze(field(), field()).mismatches).toEqual([])
  })

  it('detects truncate when source maxLength exceeds target maxLength', () => {
    const src = field({ dataType: 'string', maxLength: 200 })
    const tgt = field({ dataType: 'string', maxLength: 50 })
    expect(analyze(src, tgt).mismatches).toContain('truncate')
  })

  it('detects truncate when target has maxLength and source has none', () => {
    const src = field({ dataType: 'string' })
    const tgt = field({ dataType: 'string', maxLength: 50 })
    expect(analyze(src, tgt).mismatches).toContain('truncate')
  })

  it('does not detect truncate when source fits within target maxLength', () => {
    const src = field({ dataType: 'string', maxLength: 30 })
    const tgt = field({ dataType: 'string', maxLength: 50 })
    expect(analyze(src, tgt).mismatches).not.toContain('truncate')
  })

  it('detects default when source is optional and target is required', () => {
    const src = field({ required: false })
    const tgt = field({ required: true })
    expect(analyze(src, tgt).mismatches).toContain('default')
  })

  it('does not detect default when both are required', () => {
    const src = field({ required: true })
    const tgt = field({ required: true })
    expect(analyze(src, tgt).mismatches).not.toContain('default')
  })

  it('does not detect cast for a castable pair (number → string is silent)', () => {
    const src = field({ dataType: 'number' })
    const tgt = field({ dataType: 'string' })
    expect(analyze(src, tgt).mismatches).not.toContain('cast')
  })

  it.each<[string, Partial<SchemaField>, Partial<SchemaField>, MismatchType[]]>([
    ['boolean → fixed texts', { dataType: 'boolean' }, {}, ['enum']],
    ['number → fixed texts', { dataType: 'number' }, {}, ['enum']],
    ['date → fixed texts', { dataType: 'date' }, {}, ['enum']],
    ['free text → fixed texts', {}, {}, ['enum']],
    ['free text → fixed texts with a maxLength', {}, { maxLength: 5 }, ['enum']],
    ['other fixed texts', { enumValues: ['open', 'O'] }, {}, ['enum']],
    ['fixed texts the target all accepts', { enumValues: ['open'] }, {}, []],
    ['an optional source', { dataType: 'boolean' }, { required: true }, ['enum', 'default']],
    [
      'boolean → "true"/"false"',
      { dataType: 'boolean' },
      { enumValues: ['true', 'false'] },
      ['cast'],
    ],
    ['a boolean target', {}, { dataType: 'boolean', enumValues: ['true', 'false'] }, ['cast']],
  ])('target with fixed values, from %s', (_, source, target, expected) => {
    const tgt = field({ enumValues: ['open', 'dicht'], ...target })
    expect(analyze(field(source), tgt).mismatches).toEqual(expected)
  })

  it('raises a date-format mismatch only when one date has a time and the other not', () => {
    const date = field({ dataType: 'date', dateNotation: 'date' })
    const dateTime = field({ dataType: 'date', dateNotation: 'date-time' })
    expect(analyze(date, dateTime).mismatches).toEqual(['date-format'])
    expect(analyze(dateTime, date).mismatches).toEqual(['date-format'])
    expect(analyze(dateTime, dateTime).status).toBe('compatible')
    expect(analyze(date, date).status).toBe('compatible')
  })

  it('does not raise a date-format mismatch when the notation is unknown', () => {
    // SchemaField carries no explicit format info; there's nothing to
    // detect. If format metadata is introduced later, reinstate the check
    // (and the corresponding mismatch card + DateFormatDialog will become
    // reachable again).
    const src = field({ dataType: 'date' })
    const tgt = field({ dataType: 'date' })
    expect(analyze(src, tgt).mismatches).not.toContain('date-format')
  })

  it('returns no mismatches for an incompatible pair', () => {
    // Nothing the administrator can add resolves a fundamental type clash —
    // status='incompatible' carries the outcome, mismatches stays empty.
    expect(
      analyze(field({ dataType: 'object' }), field({ dataType: 'string' })).mismatches,
    ).toEqual([])
  })

  it('detects both truncate and default for optional long string → required short string', () => {
    const src = field({ dataType: 'string', maxLength: 100, required: false })
    const tgt = field({ dataType: 'string', maxLength: 50, required: true })
    const result = analyze(src, tgt).mismatches
    expect(result).toContain('truncate')
    expect(result).toContain('default')
  })
})

describe('isMismatchResolved', () => {
  it('returns true when a rule resolves the mismatch with a non-empty expression', () => {
    const rules = [
      rule({
        resolvesMismatch: 'truncate',
        expression: '$length($) > 50 ? $substring($, 0, 47) & "..." : $',
      }),
    ]
    expect(isMismatchResolved('truncate', mapping(rules))).toBe(true)
  })

  it('returns false when no rule claims the mismatch', () => {
    const rules = [rule({ resolvesMismatch: 'default', expression: '$ != null ? $ : "x"' })]
    expect(isMismatchResolved('truncate', mapping(rules))).toBe(false)
  })

  it('returns false when the matching rule has an empty expression', () => {
    const rules = [rule({ resolvesMismatch: 'truncate', expression: '' })]
    expect(isMismatchResolved('truncate', mapping(rules))).toBe(false)
  })

  it('returns false when the matching rule has a whitespace-only expression', () => {
    const rules = [rule({ resolvesMismatch: 'truncate', expression: '   ' })]
    expect(isMismatchResolved('truncate', mapping(rules))).toBe(false)
  })

  it('returns true when at least one of multiple rules resolves the mismatch', () => {
    const rules = [
      rule({ resolvesMismatch: 'default', expression: '$ != null ? $ : "x"' }),
      rule({
        resolvesMismatch: 'truncate',
        expression: '$length($) > 50 ? $substring($, 0, 47) & "..." : $',
      }),
    ]
    expect(isMismatchResolved('truncate', mapping(rules))).toBe(true)
  })

  // isMismatchResolved deliberately ignores manuallyResolvedMismatches — that
  // signal is surfaced separately (CouplingDetailPanel keeps the "undo"
  // control visible for a manually-resolved mismatch) and folded in only by
  // isResolved, see that describe block below.
  it('ignores manuallyResolved — returns false even when type is manually resolved', () => {
    expect(
      isMismatchResolved('truncate', mapping([], { manuallyResolvedMismatches: ['truncate'] })),
    ).toBe(false)
  })

  it('returns true when resolved by rule regardless of manuallyResolved', () => {
    const rules = [rule({ resolvesMismatch: 'truncate', expression: '$substring($, 0, 47)' })]
    expect(isMismatchResolved('truncate', mapping(rules, { manuallyResolvedMismatches: [] }))).toBe(
      true,
    )
  })

  // Scenario: A static value matching the target type resolves the problem
  // A static-value rule (added via the "Oplossen" dialog, tagged with
  // resolvesMismatch) resolves missing-source exactly like any other
  // mismatch-solution rule — no special-casing needed.
  it('missing-source is resolved by a static-value rule tagged with resolvesMismatch', () => {
    const rules = [rule({ resolvesMismatch: 'missing-source', expression: '"actief"' })]
    expect(isMismatchResolved('missing-source', mapping(rules))).toBe(true)
  })

  // Scenario: A JSONata expression does not auto-resolve the problem
  // A freeform expression added via the generic editor (source: 'manual', no
  // resolvesMismatch) never auto-resolves — only the dialog's tagged rule, or
  // manual acknowledgement (isResolved), does.
  it('missing-source is NOT resolved by a freeform expression with no resolvesMismatch', () => {
    const rules = [rule({ expression: '"actief"', source: 'manual', resolvesMismatch: undefined })]
    expect(isMismatchResolved('missing-source', mapping(rules))).toBe(false)
  })

  it('missing-source stays unresolved with no rule at all', () => {
    expect(isMismatchResolved('missing-source', mapping([]))).toBe(false)
  })
})

describe('isResolved', () => {
  it('returns true for compatible fields with no rules', () => {
    const analysis = analyze(field(), field())
    expect(isResolved(analysis, mapping([]))).toBe(true)
  })

  it('returns false when a mismatch has no resolving rule', () => {
    const src = field({ dataType: 'string', maxLength: 100 })
    const tgt = field({ dataType: 'string', maxLength: 50 })
    expect(isResolved(analyze(src, tgt), mapping([]))).toBe(false)
  })

  it('returns true when all detected mismatches are resolved', () => {
    const src = field({ dataType: 'string', maxLength: 100 })
    const tgt = field({ dataType: 'string', maxLength: 50 })
    const rules = [
      rule({
        resolvesMismatch: 'truncate',
        expression: '$length($) > 50 ? $substring($, 0, 47) & "..." : $',
      }),
    ]
    expect(isResolved(analyze(src, tgt), mapping(rules))).toBe(true)
  })

  it('returns false when at least one mismatch is unresolved', () => {
    const src = field({ dataType: 'string', maxLength: 100, required: false })
    const tgt = field({ dataType: 'string', maxLength: 50, required: true })
    const rules = [
      rule({
        resolvesMismatch: 'truncate',
        expression: '$length($) > 50 ? $substring($, 0, 47) & "..." : $',
      }),
    ]
    expect(isResolved(analyze(src, tgt), mapping(rules))).toBe(false)
  })

  it('returns true when all mismatches are manually resolved', () => {
    const src = field({ dataType: 'string', maxLength: 100 })
    const tgt = field({ dataType: 'string', maxLength: 50 })
    const m = { ...mapping([]), manuallyResolvedMismatches: ['truncate' as MismatchType] }
    expect(isResolved(analyze(src, tgt), m)).toBe(true)
  })

  it('returns false when only some mismatches are manually resolved', () => {
    const src = field({ dataType: 'string', maxLength: 100, required: false })
    const tgt = field({ dataType: 'string', maxLength: 50, required: true })
    const m = { ...mapping([]), manuallyResolvedMismatches: ['truncate' as MismatchType] }
    expect(isResolved(analyze(src, tgt), m)).toBe(false)
  })

  it('returns false for an incompatible pair regardless of rules', () => {
    // Old isMappingComplete returned true here (mismatches was empty and
    // .every returns true); the UI hid the bug by keying off validationStatus
    // instead of isComplete. The new isResolved is honest.
    const src = field({ dataType: 'object' })
    const tgt = field({ dataType: 'string' })
    expect(isResolved(analyze(src, tgt), mapping([]))).toBe(false)
  })

  // Scenario: The persistent default-value problem stays visible after being resolved
  it('a source-less coupling is unresolved with no rule and no manual resolution', () => {
    expect(isResolved(DEFAULT_VALUE_REQUIRED_ANALYSIS, mapping([]))).toBe(false)
  })

  // Scenario: A static value matching the target type resolves the problem
  it('a source-less coupling resolves once a static-value rule is added', () => {
    const rules = [rule({ resolvesMismatch: 'missing-source', expression: '42' })]
    expect(isResolved(DEFAULT_VALUE_REQUIRED_ANALYSIS, mapping(rules))).toBe(true)
  })

  // Scenario: A JSONata expression does not auto-resolve the problem
  it('a source-less coupling stays unresolved after adding a JSONata expression alone', () => {
    const rules = [rule({ expression: '{"status": "actief"}', source: 'manual' })]
    expect(isResolved(DEFAULT_VALUE_REQUIRED_ANALYSIS, mapping(rules))).toBe(false)
  })

  it('a source-less coupling resolves once manually marked resolved after a JSONata expression', () => {
    const rules = [rule({ expression: '{"status": "actief"}', source: 'manual' })]
    const m = mapping(rules, { manuallyResolvedMismatches: ['missing-source'] })
    expect(isResolved(DEFAULT_VALUE_REQUIRED_ANALYSIS, m)).toBe(true)
  })

  // Feature #194: a target-less coupling's problem is resolved only by naming
  // the alternative storage.
  it('a target-less coupling is unresolved without an alternative storage name', () => {
    const m = mapping([], { targetFieldId: null })
    expect(ALTERNATIVE_STORAGE_REQUIRED_ANALYSIS.mismatches).toEqual(['missing-target'])
    expect(isResolved(ALTERNATIVE_STORAGE_REQUIRED_ANALYSIS, m)).toBe(false)
  })

  // Scenario: A resolved alternative-storage coupling shows its name and a green checkmark
  it('a target-less coupling resolves once an alternative storage name is set', () => {
    const rules = [{ ...makeAlternativeStorageRule('src', 'PDF'), id: 'r' }]
    const m = mapping(rules, { targetFieldId: null })
    expect(isResolved(ALTERNATIVE_STORAGE_REQUIRED_ANALYSIS, m)).toBe(true)
  })

  it('a target-less coupling stays unresolved with only a manual expression', () => {
    const m = mapping([rule({ expression: 'src', source: 'manual' })], { targetFieldId: null })
    expect(isResolved(ALTERNATIVE_STORAGE_REQUIRED_ANALYSIS, m)).toBe(false)
  })
})
