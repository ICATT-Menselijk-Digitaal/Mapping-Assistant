/**
 * The target side can hold several API specs at once. Each loaded spec is a
 * `TargetSpec`; the UI works on one merged `Schema` in which every field knows
 * its spec (`specId`) and has an id that is unique across all specs.
 *
 * `SchemaField.path` stays the plain path within the spec. Two specs can both
 * have a `Zaak.uuid`, so never use a target path as an identifier.
 */
import {
  buildSchema,
  type Schema,
  type SchemaField,
  type SchemaFieldNode,
  type SchemaSpec,
} from '@/domain/schema'
import type { FieldMapping } from '@/types/mapping'

export interface TargetSpec {
  /** Stable, readable id derived from the name, e.g. "zaken-api". */
  id: string
  /** Display name, unique among the loaded specs. */
  name: string
  /** Position in SPEC_COLORS; stays the same when other specs are removed. */
  colorIndex: number
  schema: Schema
  rawSpec: unknown | null
}

// Dark enough for text on white (WCAG AA), and distinct from the colours that
// already mean something: indigo (default line), amber (AI trace), red (error).
export const SPEC_COLORS = [
  '#0f766e',
  '#a21caf',
  '#0369a1',
  '#9a3412',
  '#6d28d9',
  '#4d7c0f',
  '#be185d',
  '#57534e',
] as const

// Not a character sequence that occurs in schema or property names in practice.
const SEPARATOR = '#/'

export function qualifiedFieldId(specId: string, path: string): string {
  return `${specId}${SEPARATOR}${path}`
}

/** `specId` is null for an id that isn't linked to a spec. */
export function splitFieldId(id: string): { specId: string | null; path: string } {
  const at = id.indexOf(SEPARATOR)
  if (at === -1) return { specId: null, path: id }
  return { specId: id.slice(0, at), path: id.slice(at + SEPARATOR.length) }
}

export function specSlug(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug || 'doelschema'
}

/** The first colour no loaded spec uses; colours repeat once all are taken. */
export function colorIndexFor(existing: readonly Pick<TargetSpec, 'colorIndex'>[]): number {
  const used = new Set(existing.map((s) => s.colorIndex % SPEC_COLORS.length))
  const free = SPEC_COLORS.findIndex((_, i) => !used.has(i))
  return free === -1 ? existing.length % SPEC_COLORS.length : free
}

function firstFree(taken: ReadonlySet<string>, candidate: (n: number) => string): string {
  let n = 1
  while (taken.has(candidate(n))) n++
  return candidate(n)
}

/** Give a newly loaded spec a name, id and colour no other loaded spec has. */
export function createTargetSpec(
  existing: readonly TargetSpec[],
  snapshot: Pick<TargetSpec, 'schema' | 'rawSpec'>,
): TargetSpec {
  const base = snapshot.schema.name.trim() || 'Doelschema'
  const name = firstFree(new Set(existing.map((s) => s.name)), (n) =>
    n === 1 ? base : `${base} (${n})`,
  )
  const slug = specSlug(name)
  const id = firstFree(new Set(existing.map((s) => s.id)), (n) => (n === 1 ? slug : `${slug}-${n}`))
  return { ...snapshot, id, name, colorIndex: colorIndexFor(existing) }
}

export function toSchemaSpec(spec: Pick<TargetSpec, 'id' | 'name' | 'colorIndex'>): SchemaSpec {
  return {
    id: spec.id,
    name: spec.name,
    color: SPEC_COLORS[spec.colorIndex % SPEC_COLORS.length]!,
  }
}

/** Merge the specs into one schema with spec-qualified field ids, in spec order. */
export function mergeTargetSpecs(
  specs: readonly Pick<TargetSpec, 'id' | 'name' | 'colorIndex' | 'schema'>[],
): Schema {
  const roots = specs.flatMap(({ id: specId, schema }) => {
    const toNode = (field: SchemaField): SchemaFieldNode => {
      const node: SchemaFieldNode = { ...field, id: qualifiedFieldId(specId, field.id), specId }
      const children = schema.childrenOf(field.id)
      if (children.length > 0) node.children = children.map(toNode)
      return node
    }
    return schema.roots.map(toNode)
  })
  return buildSchema(specs.length === 1 ? specs[0]!.name : '', roots, specs.map(toSchemaSpec))
}

/** The spec a target field belongs to, also when the field itself no longer exists. */
export function specOfField(schema: Schema, fieldId: string | null): SchemaSpec | undefined {
  if (fieldId === null) return undefined
  const specId = schema.byId(fieldId)?.specId ?? splitFieldId(fieldId).specId
  return schema.specs.find((s) => s.id === specId)
}

/** A target field's plain path, also when the field itself no longer exists. */
export function targetPathOf(schema: Schema, fieldId: string): string {
  return schema.byId(fieldId)?.path ?? splitFieldId(fieldId).path
}

/**
 * Link couplings from before several specs could be loaded to `specId`.
 * Returns the same reference when there is nothing to link.
 */
export function qualifyLegacyMappings(
  mappings: readonly FieldMapping[],
  specId: string,
): FieldMapping[] {
  const isLegacy = (m: FieldMapping) =>
    m.targetFieldId !== null && splitFieldId(m.targetFieldId).specId === null
  if (!mappings.some(isLegacy)) return mappings as FieldMapping[]
  return mappings.map((m) =>
    isLegacy(m) ? { ...m, targetFieldId: qualifiedFieldId(specId, m.targetFieldId!) } : m,
  )
}

/** The same for rejected AI pairs ("sourceId::targetId"). */
export function qualifyLegacyPairs(pairs: readonly string[], specId: string): string[] {
  const isLegacy = (pair: string) => pair.includes('::') && !pair.includes(SEPARATOR)
  if (!pairs.some(isLegacy)) return pairs as string[]
  return pairs.map((pair) => {
    if (!isLegacy(pair)) return pair
    const at = pair.indexOf('::')
    return `${pair.slice(0, at)}::${qualifiedFieldId(specId, pair.slice(at + 2))}`
  })
}
