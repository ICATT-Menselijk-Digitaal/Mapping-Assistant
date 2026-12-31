import { describe, it, expect } from 'vitest'
import jsonata from 'jsonata'
import type { CastParams } from '@/types/mapping'
import {
  buildTruncationExpression,
  buildDefaultExpression,
  buildCastExpression,
  buildDateFormatExpression,
  buildOnTopOf,
  buildWithFallback,
  buildStaticValueExpression,
  buildSolutionLabel,
  supportsCast,
} from '../mismatchExpressions'

// These run the rules for real: comparing strings would not show that a rule
// throws on null or returns the wrong type.
async function run(expression: string, value?: unknown): Promise<unknown> {
  const input = value === undefined ? { zaak: {} } : { zaak: { veld: value } }
  return jsonata(expression).evaluate(input)
}

function cast(params: Omit<CastParams, 'type'>): string {
  return buildCastExpression({ type: 'cast', ...params }, 'zaak.veld')
}

describe('buildTruncationExpression', () => {
  it('cuts off longer text with an ellipsis that counts towards the maximum', async () => {
    expect(await run(buildTruncationExpression(10, 'zaak.veld'), 'abcdefghijkl')).toBe('abcdefg...')
  })

  it.each(['abcdefghij', '', null])('leaves %j as it is', async (value) => {
    expect(await run(buildTruncationExpression(10, 'zaak.veld'), value)).toBe(value)
  })

  it('leaves a missing value missing', async () => {
    expect(await run(buildTruncationExpression(10, 'zaak.veld'))).toBeUndefined()
  })

  it.each([1, 2, 3])('never exceeds a maximum of %i', async (max) => {
    expect(await run(buildTruncationExpression(max, 'zaak.veld'), 'abcdef')).toBe(
      'abcdef'.slice(0, max),
    )
  })

  it('works for field names with special characters', async () => {
    const expression = buildTruncationExpression(5, 'GET /zaken (200).zaak-type')
    const input = { 'GET /zaken (200)': { 'zaak-type': 'abcdefgh' } }
    expect(await jsonata(expression).evaluate(input)).toBe('ab...')
  })
})

describe('buildDefaultExpression', () => {
  it.each([
    ['string', 'onbekend', 'onbekend'],
    ['string', 'zeg "hoi"', 'zeg "hoi"'],
    ['number', '42', 42],
    ['boolean', 'false', false],
    ['date', '2026-10-07', '2026-10-07'],
  ] as const)('fills an empty %s with a value of that type', async (dataType, value, expected) => {
    const expression = buildDefaultExpression({ type: 'default', value, dataType }, 'zaak.veld')
    expect(await run(expression, null)).toBe(expected)
    expect(await run(expression)).toBe(expected)
  })

  it.each(['abc', 0, false])('keeps the source value %j', async (value) => {
    const expression = buildDefaultExpression({ type: 'default', value: 'x' }, 'zaak.veld')
    expect(await run(expression, value)).toBe(value)
  })
})

describe('buildCastExpression', () => {
  const bool = {
    from: 'string',
    to: 'boolean',
    trueValues: ['Ja', '1'],
    falseValues: ['nee', '0'],
  }

  it.each([
    [{ from: 'string', to: 'number', decimalSeparator: '.' }, '12.5', 12.5],
    [{ from: 'string', to: 'number', decimalSeparator: ',' }, ' 1.250,50 ', 1250.5],
    [bool, ' JA ', true],
    [bool, '0', false],
    [bool, 'misschien', null],
    [{ ...bool, otherwise: 'false' }, 'misschien', false],
    [{ from: 'string', to: 'date', sourceNotation: 'iso' }, '2026-04-03', '2026-04-03'],
    // Converting via UTC would make this 2 April.
    [
      { from: 'string', to: 'date', sourceNotation: 'iso' },
      '2026-04-03T00:30:00+02:00',
      '2026-04-03',
    ],
    [
      { from: 'string', to: 'date', sourceNotation: 'iso', targetNotation: 'date-time' },
      '2026-04-03',
      '2026-04-03T00:00:00Z',
    ],
    [{ from: 'string', to: 'date', sourceNotation: 'd-m-y' }, '3-4-2026', '2026-04-03'],
    [{ from: 'string', to: 'date', sourceNotation: 'd/m/y' }, '03/04/2026', '2026-04-03'],
    [{ from: 'string', to: 'date', sourceNotation: 'ymd' }, '20260403', '2026-04-03'],
    [
      { from: 'string', to: 'date', sourceNotation: 'd-m-y', targetNotation: 'date-time' },
      '03-04-2026',
      '2026-04-03T00:00:00.000Z',
    ],
    // Without a check on the notation this becomes a date in 1906.
    [{ from: 'string', to: 'date', sourceNotation: 'd-m-y' }, '2026-01-01', null],
    // Only the start is a date: adding a time would give an invalid date-time.
    ...['2026-04-03 14:18:12', '2026-04-03xyz'].map((text) => [
      { from: 'string', to: 'date', sourceNotation: 'iso', targetNotation: 'date-time' },
      text,
      null,
    ]),
    [
      { from: 'string', to: 'date', sourceNotation: 'iso', targetNotation: 'date-time' },
      '2026-04-03T14:18:12+02:00',
      '2026-04-03T14:18:12+02:00',
    ],
    [{ from: 'string', to: 'date', sourceNotation: 'iso' }, '2026-04-03 14:18:12', '2026-04-03'],
    [{ from: 'string', to: 'date', sourceNotation: 'iso' }, '2026-04-03xyz', null],
    // Dates that don't exist: JSONata would turn 31 February into 3 March.
    [{ from: 'string', to: 'date', sourceNotation: 'iso' }, '2026-13-45', null],
    [{ from: 'string', to: 'date', sourceNotation: 'iso' }, '2026-02-29', null],
    [{ from: 'string', to: 'date', sourceNotation: 'iso' }, '2028-02-29', '2028-02-29'],
    [{ from: 'string', to: 'date', sourceNotation: 'd-m-y' }, '31-02-2026', null],
    [{ from: 'string', to: 'date', sourceNotation: 'd-m-y' }, '00-12-2026', null],
    [{ from: 'string', to: 'date', sourceNotation: 'd-m-y' }, '10-10-2026', '2026-10-10'],
    [{ from: 'string', to: 'date', sourceNotation: 'd/m/y' }, '31/04/2026', null],
    [{ from: 'string', to: 'date', sourceNotation: 'ymd' }, '20260231', null],
    [{ from: 'number', to: 'string' }, 7, '7'],
    [{ from: 'boolean', to: 'string' }, false, 'false'],
    [{ from: 'date', to: 'string' }, '2026-04-03', '2026-04-03'],
    [{ from: 'number', to: 'boolean' }, 0, false],
    [{ from: 'number', to: 'boolean' }, 5, true],
    [{ from: 'boolean', to: 'number' }, true, 1],
    [{ from: 'boolean', to: 'number' }, false, 0],
  ] as [Omit<CastParams, 'type'>, unknown, unknown][])(
    '%j converts %j to %j',
    async (params, value, expected) => {
      expect(await run(cast(params), value)).toBe(expected)
    },
  )

  it.each([
    ['string', 'number'],
    ['string', 'boolean'],
    ['string', 'date'],
    ['number', 'string'],
    ['boolean', 'string'],
    ['date', 'string'],
    ['number', 'boolean'],
    ['boolean', 'number'],
  ])('%s → %s leaves an empty source empty instead of throwing', async (from, to) => {
    expect(supportsCast(from, to)).toBe(true)
    expect(await run(cast({ from, to }), null)).toBeNull()
    expect(await run(cast({ from, to }))).toBeNull()
  })

  it.each(['number', 'boolean', 'date'])('empty text → %s stays empty', async (to) => {
    expect(await run(cast({ from: 'string', to }), '')).toBeNull()
  })

  it.each([
    ['number', 'date'],
    ['date', 'number'],
    ['boolean', 'date'],
  ])('does not support %s → %s', (from, to) => {
    expect(supportsCast(from, to)).toBe(false)
    expect(() => cast({ from, to })).toThrow(`Unsupported cast: ${from} → ${to}`)
  })
})

describe('buildDateFormatExpression', () => {
  const addTime = buildDateFormatExpression(
    { type: 'date-format', from: 'date', to: 'date-time' },
    'zaak.veld',
  )
  const dropTime = buildDateFormatExpression(
    { type: 'date-format', from: 'date-time', to: 'date' },
    'zaak.veld',
  )

  it('adds midnight to a date', async () => {
    expect(await run(addTime, '2026-04-03')).toBe('2026-04-03T00:00:00Z')
  })

  it('drops the time without shifting the day to UTC', async () => {
    expect(await run(dropTime, '2026-04-03T00:30:00+02:00')).toBe('2026-04-03')
  })

  it.each([null, undefined])('leaves %s empty', async (value) => {
    expect(await run(addTime, value)).toBeNull()
    expect(await run(dropTime, value)).toBeNull()
  })
})

describe('buildOnTopOf', () => {
  it('applies a solution to the result of the existing expression', async () => {
    const shorter = buildOnTopOf('$uppercase(zaak.veld)', { type: 'truncate', maxLength: 6 })
    expect(await run(shorter, 'abcdefgh')).toBe('ABC...')
    // An expression built this way can be built on again.
    const nested = buildOnTopOf(shorter, { type: 'default', value: 'leeg' })
    expect(await run(nested, 'abcdefgh')).toBe('ABC...')
    expect(await run(nested)).toBe('leeg')
  })
})

describe('buildWithFallback', () => {
  it('converts the value and falls back to the default when there is none', async () => {
    const expression = buildWithFallback(
      cast({ from: 'string', to: 'boolean', trueValues: ['ja'], falseValues: ['nee'] }),
      'false',
    )
    expect(await run(expression, 'ja')).toBe(true)
    expect(await run(expression, null)).toBe(false)
    expect(await run(expression)).toBe(false)
  })
})

describe('buildStaticValueExpression', () => {
  it('quotes a string value', () => {
    expect(buildStaticValueExpression('actief', 'string')).toBe('"actief"')
  })

  it('escapes double quotes in a string value', () => {
    expect(buildStaticValueExpression('say "hi"', 'string')).toBe('"say \\"hi\\""')
  })

  it('leaves a number value unquoted', () => {
    expect(buildStaticValueExpression('42', 'number')).toBe('42')
  })

  it('leaves a boolean value unquoted', () => {
    expect(buildStaticValueExpression('true', 'boolean')).toBe('true')
  })

  it('quotes a date value', () => {
    expect(buildStaticValueExpression('2026-10-07', 'date')).toBe('"2026-10-07"')
  })
})

describe('buildSolutionLabel', () => {
  it.each([
    [{ type: 'truncate', maxLength: 50 }, 'Afkappen op 50 tekens'],
    [{ type: 'default', value: 'onbekend' }, 'Standaardwaarde: onbekend'],
    [{ type: 'alternative-storage', name: 'PDF' }, 'Alternatieve opslag: PDF'],
    [{ type: 'static-value', value: 'test', dataType: 'string' }, 'Standaardwaarde: test'],
    [{ type: 'cast', from: 'number', to: 'string' }, 'Getal naar tekst'],
    [{ type: 'cast', from: 'string', to: 'boolean' }, 'Tekst naar ja/nee'],
    [
      { type: 'cast', from: 'string', to: 'date', targetNotation: 'date-time' },
      'Tekst naar datum en tijd',
    ],
    [{ type: 'date-format', from: 'date-time', to: 'date' }, 'Datum en tijd naar datum'],
  ] as const)('describes %j in Dutch', (params, label) => {
    expect(buildSolutionLabel(params)).toBe(label)
  })
})
