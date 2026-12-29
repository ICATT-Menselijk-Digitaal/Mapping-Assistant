import type { DateNotation } from '@/types/schema'

/**
 * Small colour-and-label descriptor for the type badges shown next to
 * schema-field rows across the canvas. Centralised so every field-rendering
 * component uses the same palette and abbreviations.
 */
export interface FieldTypeBadge {
  bg: string
  text: string
  label: string
}

const FALLBACK_BADGE: FieldTypeBadge = { bg: 'bg-slate-100', text: 'text-slate-400', label: '?' }

const BADGES: Record<string, FieldTypeBadge> = {
  string: { bg: 'bg-blue-50', text: 'text-blue-600', label: 'str' },
  number: { bg: 'bg-amber-50', text: 'text-amber-600', label: 'num' },
  boolean: { bg: 'bg-purple-50', text: 'text-purple-600', label: 'bool' },
  date: { bg: 'bg-emerald-50', text: 'text-emerald-600', label: 'date' },
  object: { bg: 'bg-slate-100', text: 'text-slate-500', label: 'obj' },
  array: { bg: 'bg-cyan-50', text: 'text-cyan-600', label: 'arr' },
}

export const ENUM_BADGE: FieldTypeBadge = {
  bg: 'bg-indigo-50',
  text: 'text-indigo-600',
  label: 'enum',
}

const TYPE_LABELS: Record<string, string> = {
  string: 'tekst',
  number: 'getal',
  boolean: 'ja/nee',
  date: 'datum',
  object: 'object',
  array: 'lijst',
}

/** The data type in plain Dutch, for text aimed at less technical users. */
export function dataTypeLabel(dataType: string, notation?: DateNotation): string {
  if (dataType === 'date' && notation === 'date-time') return 'datum en tijd'
  return TYPE_LABELS[dataType] ?? 'onbekend type'
}

export function fieldTypeBadge(dataType: string, notation?: DateNotation): FieldTypeBadge {
  const badge = BADGES[dataType] ?? FALLBACK_BADGE
  return dataType === 'date' && notation === 'date-time' ? { ...badge, label: 'datetime' } : badge
}

/** The pill showing an alternative-storage coupling's name (Feature #194) in place of a target field. */
export const ALTERNATIVE_STORAGE_BADGE: FieldTypeBadge = {
  bg: 'bg-teal-50',
  text: 'text-teal-700',
  label: 'opslag',
}
