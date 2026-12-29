import type {
  CastParams,
  DateFormatParams,
  DefaultParams,
  ExpressionSolution,
  SolutionParams,
  StaticValueDataType,
  StaticValueParams,
} from '@/types/mapping'
import type { DateNotation } from '@/types/schema'
import { jsonataPath } from './jsonataExpression'
import { dataTypeLabel } from './fieldTypeBadge'

// Every expression below must cope with a missing or null source value:
// functions like $length and $number throw on null, which would stop the
// migration, and $string(null) gives the text "null".

// Holds the result so far when a solution is added to an existing expression.
const VALUE = '$waarde'

function reference(path: string): string {
  return path === VALUE ? VALUE : jsonataPath(path)
}

function textLiteral(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

const ELLIPSIS = '...'

export function buildTruncationExpression(maxLength: number, sourcePath: string): string {
  const src = reference(sourcePath)
  const shortened =
    maxLength > ELLIPSIS.length
      ? `$substring(${src}, 0, ${maxLength - ELLIPSIS.length}) & "${ELLIPSIS}"`
      : `$substring(${src}, 0, ${maxLength})`
  return `${src} != null and $length(${src}) > ${maxLength} ? ${shortened} : ${src}`
}

/** A literal JSONata value, typed to match the target field. */
export function buildStaticValueExpression(value: string, dataType: StaticValueDataType): string {
  return dataType === 'number' || dataType === 'boolean' ? value : textLiteral(value)
}

/** The value a default resolves to, without the check whether the source is empty. */
export function buildDefaultValue(params: DefaultParams | StaticValueParams): string {
  return buildStaticValueExpression(params.value, params.dataType ?? 'string')
}

export function buildDefaultExpression(params: DefaultParams, sourcePath: string): string {
  const src = reference(sourcePath)
  return `${src} != null ? ${src} : ${buildDefaultValue(params)}`
}

/** One expression: convert the value, and use `fallback` when that leaves nothing. */
export function buildWithFallback(conversion: string, fallback: string): string {
  return `(${VALUE} := ${conversion}; ${VALUE} != null ? ${VALUE} : ${fallback})`
}

// Both read the text itself instead of using $toMillis: that shifts to UTC,
// which can change the day.
function isoToNotation(src: string, notation: DateNotation): string {
  return notation === 'date-time'
    ? `($contains(${src}, "T") ? ${src} : ${src} & "T00:00:00Z")`
    : `$substring(${src}, 0, 10)`
}

export function buildDateFormatExpression(params: DateFormatParams, sourcePath: string): string {
  const src = reference(sourcePath)
  return `${src} != null ? ${isoToNotation(src, params.to)} : null`
}

const TEXT_DATES = {
  iso: { pattern: String.raw`/^\d{4}-\d{2}-\d{2}/`, picture: null },
  'd-m-y': { pattern: String.raw`/^\d{1,2}-\d{1,2}-\d{4}$/`, picture: '[D1]-[M1]-[Y0001]' },
  'd/m/y': { pattern: String.raw`/^\d{1,2}\/\d{1,2}\/\d{4}$/`, picture: '[D1]/[M1]/[Y0001]' },
  ymd: { pattern: String.raw`/^\d{8}$/`, picture: '[Y0001][M01][D01]' },
} as const

function textToDate(src: string, params: CastParams): string {
  const { pattern, picture } = TEXT_DATES[params.sourceNotation ?? 'iso']
  const notation = params.targetNotation ?? 'date'
  let converted: string
  if (picture !== null) {
    const millis = `$toMillis(${src}, "${picture}")`
    converted =
      notation === 'date-time'
        ? `$fromMillis(${millis})`
        : `$fromMillis(${millis}, "[Y0001]-[M01]-[D01]")`
  } else {
    converted = isoToNotation(src, notation)
  }
  // Without the pattern check a text in another notation becomes a wrong date.
  return `${src} != null and $contains(${src}, ${pattern}) ? ${converted} : null`
}

function textToBoolean(src: string, params: CastParams): string {
  const list = (values: string[] = []) =>
    `[${values.map((v) => textLiteral(v.trim().toLowerCase())).join(', ')}]`
  const value = `$lowercase($trim(${src}))`
  const otherwise = params.otherwise ?? 'null'
  return (
    `${src} != null and ${src} != "" ? ` +
    `(${value} in ${list(params.trueValues)} ? true : ` +
    `${value} in ${list(params.falseValues)} ? false : ${otherwise}) : null`
  )
}

function textToNumber(src: string, params: CastParams): string {
  const digits =
    params.decimalSeparator === ','
      ? `$replace($replace($trim(${src}), ".", ""), ",", ".")`
      : `$trim(${src})`
  return `${src} != null and ${src} != "" ? $number(${digits}) : null`
}

const CASTS: Record<string, (src: string, params: CastParams) => string> = {
  'string-number': textToNumber,
  'string-boolean': textToBoolean,
  'string-date': textToDate,
  'number-string': (src) => `${src} != null ? $string(${src}) : null`,
  'boolean-string': (src) => `${src} != null ? $string(${src}) : null`,
  'date-string': (src) => `${src} != null ? $string(${src}) : null`,
  'number-boolean': (src) => `${src} != null ? ${src} != 0 : null`,
  'boolean-number': (src) => `${src} != null ? (${src} ? 1 : 0) : null`,
}

/** Whether MAP can write the conversion itself. number ↔ date can mean too many things. */
export function supportsCast(from: string, to: string): boolean {
  return `${from}-${to}` in CASTS
}

export function buildCastExpression(params: CastParams, sourcePath: string): string {
  const build = CASTS[`${params.from}-${params.to}`]
  if (!build) throw new Error(`Unsupported cast: ${params.from} → ${params.to}`)
  return build(reference(sourcePath), params)
}

/** The expression for a solution on its own. A static value needs no source. */
export function buildSolutionExpression(params: ExpressionSolution, sourcePath = ''): string {
  switch (params.type) {
    case 'truncate':
      return buildTruncationExpression(params.maxLength, sourcePath)
    case 'default':
      return buildDefaultExpression(params, sourcePath)
    case 'cast':
      return buildCastExpression(params, sourcePath)
    case 'date-format':
      return buildDateFormatExpression(params, sourcePath)
    case 'static-value':
      return buildDefaultValue(params)
  }
}

/** One expression that applies a solution to the result of an existing expression. */
export function buildOnTopOf(expression: string, params: ExpressionSolution): string {
  return `(${VALUE} := ${expression}; ${buildSolutionExpression(params, VALUE)})`
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function buildSolutionLabel(params: SolutionParams): string {
  switch (params.type) {
    case 'truncate':
      return `Afkappen op ${params.maxLength} tekens`
    case 'default':
    case 'static-value':
      return `Standaardwaarde: ${params.value}`
    case 'cast':
      return capitalize(
        `${dataTypeLabel(params.from)} naar ${dataTypeLabel(params.to, params.targetNotation)}`,
      )
    case 'date-format':
      return capitalize(
        `${dataTypeLabel('date', params.from)} naar ${dataTypeLabel('date', params.to)}`,
      )
    case 'alternative-storage':
      return `Alternatieve opslag: ${params.name}`
  }
}
