/**
 * Which required target fields still need a coupling.
 *
 * "Required" only counts within an object that is used: an optional object may
 * be left out as a whole, including its required fields. As soon as one field
 * in it (at any depth) is coupled, the object will exist in the result, so all
 * its required fields have to be coupled too. The same goes for the schemas
 * themselves (e.g. "Zaak"): one without couplings isn't created at all.
 */
import type { Schema, SchemaField, SchemaSpec } from '@/domain/schema'
import { specOfField } from '@/domain/targetSpecs'
import type { FieldMapping } from '@/types/mapping'

export interface MissingField {
  field: SchemaField
  /**
   * True for a required object that has no required fields of its own: it can't
   * be coupled itself, but coupling any field in it is enough.
   */
  anyChild: boolean
}

export interface IncompleteObject {
  /** Unique across specs: two specs can both have a "Zaak". */
  key: string
  /** The schema name, or empty for a spec that has only one schema. */
  name: string
  spec: SchemaSpec | undefined
  missing: MissingField[]
}

// Not up to the first dot: a schema name can contain dots itself.
function objectNameOf(root: SchemaField): string {
  return root.path.slice(0, Math.max(0, root.path.length - root.name.length - 1))
}

/** The partially coupled target objects, with the required fields they still miss. */
export function findIncompleteObjects(
  target: Schema,
  mappings: readonly Pick<FieldMapping, 'targetFieldId'>[],
): IncompleteObject[] {
  const mapped = new Set<string>()
  // The coupled fields and every object they are in.
  const used = new Set<string>()
  for (const { targetFieldId } of mappings) {
    // Skips alternative storage and orphaned couplings.
    if (targetFieldId === null || !target.has(targetFieldId)) continue
    mapped.add(targetFieldId)
    for (const field of target.pathOf(targetFieldId)) used.add(field.id)
  }

  function missingIn(fields: readonly SchemaField[]): MissingField[] {
    return fields.flatMap((field) => {
      if (mapped.has(field.id)) return []
      const isUsed = used.has(field.id)
      // A read-only field is filled by the target system; OpenAPI only requires
      // it in responses.
      if (!isUsed && (!field.required || field.readOnly)) return []

      const children = target.childrenOf(field.id)
      if (children.length === 0) return [{ field, anyChild: false }]
      const missing = missingIn(children)
      return isUsed || missing.length > 0 ? missing : [{ field, anyChild: true }]
    })
  }

  const objects = new Map<string, { name: string; roots: SchemaField[] }>()
  for (const root of target.roots) {
    const name = objectNameOf(root)
    const key = JSON.stringify([root.specId ?? null, name])
    const object = objects.get(key)
    if (object) object.roots.push(root)
    else objects.set(key, { name, roots: [root] })
  }

  return [...objects]
    .filter(([, { roots }]) => roots.some((root) => used.has(root.id)))
    .map(([key, { name, roots }]) => ({
      key,
      name,
      spec: specOfField(target, roots[0]!.id),
      missing: missingIn(roots),
    }))
    .filter(({ missing }) => missing.length > 0)
}
