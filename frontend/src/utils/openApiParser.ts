import type { DataType } from '@/types'
import { buildSchema, type Schema, type SchemaFieldNode } from '@/domain/schema'

function mapType(prop: Record<string, unknown>): DataType {
  if (prop.format === 'date' || prop.format === 'date-time') return 'date'
  const map: Record<string, DataType> = {
    string: 'string',
    integer: 'number',
    number: 'number',
    boolean: 'boolean',
    object: 'object',
    array: 'array',
  }
  return map[prop.type as string] ?? 'unknown'
}

function extractEnumValues(prop: Record<string, unknown>): string[] | undefined {
  const raw = prop.enum
  if (!Array.isArray(raw) || raw.length === 0) return undefined
  return raw.map((v) => String(v))
}

// Build a leaf/node SchemaFieldNode from a resolved property schema. Centralises
// the enum handling: an enum property keeps its base scalar dataType (JSON
// Schema convention: `type` is often omitted next to `enum`, in which case we
// fall back to 'string' rather than leaving it 'unknown'), and its allowed
// values are carried on the node for the schema panel to render.
function buildFieldNode(
  propName: string,
  path: string,
  display: Record<string, unknown>,
  required: readonly string[],
): SchemaFieldNode {
  const enumValues = extractEnumValues(display)
  const baseType = mapType(display)
  const dataType: DataType = enumValues && baseType === 'unknown' ? 'string' : baseType
  const field: SchemaFieldNode = {
    id: path,
    name: propName,
    path,
    dataType,
    required: required.includes(propName),
    description: display.description as string | undefined,
    maxLength: display.maxLength as number | undefined,
  }
  if (enumValues) field.enumValues = enumValues
  if (display.readOnly === true) field.readOnly = true
  if (display.format === 'date' || display.format === 'date-time')
    field.dateNotation = display.format
  return field
}

function resolveRef(ref: string, schemas: Record<string, unknown>): Record<string, unknown> | null {
  // Handles local $ref: '#/components/schemas/Foo' or '#/definitions/Foo'
  const parts = ref.split('/')
  const name = parts[parts.length - 1] as string | undefined
  if (!name) return null
  return (schemas[name] as Record<string, unknown>) ?? null
}

function refName(ref: string): string | undefined {
  const parts = ref.split('/')
  return parts[parts.length - 1]
}

function isNullSchema(s: Record<string, unknown>): boolean {
  return s.type === 'null'
}

interface Resolved {
  schema: Record<string, unknown>
  // $ref names consumed to reach `schema`, from the root of the current
  // field's tree walk. Grows going deeper, never shrinks or resets between
  // sibling branches — that's what lets a later $ref back to an
  // already-visited name be recognized as a cycle rather than legitimate
  // reuse of the same schema in an unrelated branch.
  visitedRefs: ReadonlySet<string>
  // True when `schema` IS a cycle-breaking stub (a $ref repeated on this
  // path, see below) — a signal to the caller building the field tree that
  // this node's own properties must not be expanded into children, even
  // though they're present. Cleared by allOf (a merge always produces a
  // new, legitimate combined shape, whatever its branches were); passed
  // through by anyOf/oneOf (picking a branch doesn't create new content, it
  // just forwards that branch's nature).
  hitCycle: boolean
}

// Follows $ref and unwraps allOf/anyOf/oneOf composition into one merged,
// concrete schema object. allOf merges every branch's properties together
// with the schema's own directly-declared properties (a schema can both
// `allOf` a base and declare fields of its own alongside it); anyOf/oneOf
// pick the first non-null branch (the common OpenAPI 3.1 "nullable $ref"
// pattern: anyOf: [{ $ref: ... }, { type: 'null' }]). A true heterogeneous
// union (multiple differently-typed non-null branches) isn't modeled — the
// first non-null branch wins, same as picking a representative type.
//
// A $ref that points back to a schema already on this path is a real,
// valid OpenAPI shape — most commonly a discriminator, where a base schema
// offers itself via oneOf (Subject -> Persoon | Bedrijf) and each option
// reaches back to the base via allOf to inherit its shared fields (Persoon
// -> allOf -> Subject). That reach-back must resolve (Persoon needs
// Subject's fields), but must not re-examine Subject's own oneOf again, or
// it recurses forever picking the same option. So a repeated $ref resolves
// to the target's own flat properties directly, skipping its composition —
// enough to merge into an allOf, and marked via `hitCycle` so a direct hit
// (rather than one flattened into a merge) isn't expanded into children
// (that case is the OTHER common shape: genuine self-reference, e.g. a
// "previous version" field with no natural end).
function resolveComposition(
  p: Record<string, unknown>,
  allSchemas: Record<string, unknown>,
  visitedRefs: ReadonlySet<string>,
): Resolved {
  if (p.$ref && typeof p.$ref === 'string') {
    const name = refName(p.$ref)
    if (!name) return { schema: p, visitedRefs, hitCycle: false }
    if (visitedRefs.has(name)) {
      const refSchema = resolveRef(p.$ref, allSchemas)
      return {
        schema: {
          ...p,
          type: 'object',
          properties: refSchema?.properties,
          required: refSchema?.required,
        },
        visitedRefs,
        hitCycle: true,
      }
    }
    const refSchema = resolveRef(p.$ref, allSchemas)
    if (!refSchema) return { schema: p, visitedRefs, hitCycle: false }
    return resolveComposition(refSchema, allSchemas, new Set(visitedRefs).add(name))
  }

  if (Array.isArray(p.allOf)) {
    const resolvedBranches = (p.allOf as Record<string, unknown>[]).map((b) =>
      resolveComposition(b, allSchemas, visitedRefs),
    )
    const branches = resolvedBranches.map((r) => r.schema)
    const mergedVisited = new Set(visitedRefs)
    for (const r of resolvedBranches) for (const name of r.visitedRefs) mergedVisited.add(name)
    const ownProperties = (p.properties as Record<string, unknown> | undefined) ?? {}
    const properties = Object.assign(
      {},
      ...branches.map((b) => b.properties ?? {}),
      ownProperties,
    ) as Record<string, unknown>
    const ownRequired = (p.required as string[]) ?? []
    const required = [...branches.flatMap((b) => (b.required as string[]) ?? []), ...ownRequired]
    const typedBranch = branches.find((b) => typeof b.type === 'string')
    return {
      schema: {
        ...p,
        ...(typedBranch ? { type: typedBranch.type } : {}),
        ...(Object.keys(properties).length > 0 ? { properties, required } : {}),
      },
      visitedRefs: mergedVisited,
      hitCycle: false,
    }
  }

  const branchList = (p.anyOf ?? p.oneOf) as Record<string, unknown>[] | undefined
  if (Array.isArray(branchList)) {
    const resolvedBranches = branchList.map((b) => resolveComposition(b, allSchemas, visitedRefs))
    const chosen = resolvedBranches.find((r) => !isNullSchema(r.schema)) ?? resolvedBranches[0]
    if (!chosen) return { schema: p, visitedRefs, hitCycle: false }
    return {
      schema: { ...p, ...chosen.schema },
      visitedRefs: chosen.visitedRefs,
      hitCycle: chosen.hitCycle,
    }
  }

  return { schema: p, visitedRefs, hitCycle: false }
}

// Resolves $ref/composition, then normalizes: a resolved schema with
// properties but no explicit "type" (common for $ref targets and merged
// allOf branches) is treated as an object, matching how a plain inline
// `{ type: 'object', properties: {...} }` field is read.
function resolveSchema(
  p: Record<string, unknown>,
  allSchemas: Record<string, unknown>,
  visitedRefs: ReadonlySet<string> = new Set(),
): Resolved {
  const resolved = resolveComposition(p, allSchemas, visitedRefs)
  if (resolved.schema.properties && !resolved.schema.type) {
    return { ...resolved, schema: { ...resolved.schema, type: 'object' } }
  }
  return resolved
}

// Returns children for a property that is an object, $ref, composed
// (allOf/anyOf/oneOf), or array-of-objects
function childrenFor(
  p: Record<string, unknown>,
  allSchemas: Record<string, unknown>,
  path: string,
  visitedRefs: ReadonlySet<string> = new Set(),
): SchemaFieldNode[] | undefined {
  const resolved = resolveSchema(p, allSchemas, visitedRefs)
  // A direct cycle hit (see resolveComposition) still reports its target's
  // own properties so it can be merged into an allOf — but as a node in the
  // tree itself, those properties must not be expanded, or a genuinely
  // self-referencing field (e.g. Document.vorigeVersie -> Document) would
  // recurse forever rebuilding the same subtree.
  if (resolved.hitCycle) return undefined
  // An enum property is a leaf, regardless of what shape its underlying
  // schema would otherwise suggest — allowed values take precedence over any
  // nested structure.
  if (extractEnumValues(resolved.schema)) return undefined
  if (resolved.schema.properties) {
    return extractChildren(resolved.schema, allSchemas, path, resolved.visitedRefs)
  }
  if (resolved.schema.type === 'array') {
    const items = resolved.schema.items as Record<string, unknown> | undefined
    if (items) return childrenFor(items, allSchemas, path, resolved.visitedRefs)
  }
  return undefined
}

function extractChildren(
  schema: Record<string, unknown>,
  allSchemas: Record<string, unknown>,
  parentPath: string,
  visitedRefs: ReadonlySet<string> = new Set(),
): SchemaFieldNode[] | undefined {
  const properties = schema.properties as Record<string, unknown> | undefined
  if (!properties) return undefined

  const required = (schema.required as string[]) ?? []
  const children: SchemaFieldNode[] = []

  for (const [propName, prop] of Object.entries(properties)) {
    const p = prop as Record<string, unknown>
    const path = `${parentPath}.${propName}`

    // Resolve $ref/composition at this level so mapType and description
    // come from the target/merged schema
    const display = resolveSchema(p, allSchemas, visitedRefs).schema

    const field = buildFieldNode(propName, path, display, required)

    const nested = childrenFor(p, allSchemas, path, visitedRefs)
    if (nested) field.children = nested

    children.push(field)
  }

  return children.length > 0 ? children : undefined
}

function parseOpenApiTree(spec: unknown): SchemaFieldNode[] {
  if (!spec || typeof spec !== 'object') throw new Error('Invalid spec: expected an object')

  const s = spec as Record<string, unknown>

  if (!('openapi' in s) && !('swagger' in s)) {
    throw new Error('Geen geldig OpenAPI-schema: veld "openapi" of "swagger" ontbreekt')
  }

  const schemas: Record<string, unknown> =
    ((s.components as Record<string, unknown>)?.schemas as Record<string, unknown>) ??
    (s.definitions as Record<string, unknown>) ??
    {}

  const schemaNames = Object.keys(schemas)
  if (schemaNames.length === 0) return []

  const fields: SchemaFieldNode[] = []
  const multiSchema = schemaNames.length > 1

  for (const schemaName of schemaNames) {
    const schema = schemas[schemaName] as Record<string, unknown>
    const properties = schema.properties as Record<string, unknown> | undefined
    if (!properties) continue

    const required = (schema.required as string[]) ?? []

    for (const [propName, prop] of Object.entries(properties)) {
      const p = prop as Record<string, unknown>
      const path = multiSchema ? `${schemaName}.${propName}` : propName

      // Resolve $ref/composition at this level so display type/description
      // come from the target/merged schema
      const display = resolveSchema(p, schemas).schema

      const field = buildFieldNode(propName, path, display, required)

      const children = childrenFor(p, schemas, path)
      if (children) field.children = children

      fields.push(field)
    }
  }

  return fields
}

function extractSchemaName(spec: unknown): string {
  if (!spec || typeof spec !== 'object') return ''
  const s = spec as Record<string, unknown>
  const info = s.info as Record<string, unknown> | undefined
  return (info?.title as string) ?? ''
}

export function parseOpenApiSchema(spec: unknown): Schema {
  const tree = parseOpenApiTree(spec)
  return buildSchema(extractSchemaName(spec), tree)
}

export function parseOpenApiSchemaFiltered(
  spec: unknown,
  allowedNames: string[],
  inlineSchemas: OperationSchemas['inlineSchemas'] = new Map(),
): Schema {
  if (!spec || typeof spec !== 'object') return buildSchema('', [])
  const s = spec as Record<string, unknown>

  const allSchemas: Record<string, unknown> =
    ((s.components as Record<string, unknown>)?.schemas as Record<string, unknown>) ??
    (s.definitions as Record<string, unknown>) ??
    {}

  const allowedSet = new Set(allowedNames)
  const allSchemaNames = Object.keys(allSchemas)
  const filteredNames = allSchemaNames.filter((n) => allowedSet.has(n))

  // Use full schema count for path prefix consistency with the stored schema's field IDs
  const multiSchema = allSchemaNames.length > 1
  const fields: SchemaFieldNode[] = []

  for (const schemaName of filteredNames) {
    const schemaDef = allSchemas[schemaName] as Record<string, unknown>
    const schema = resolveSchema(schemaDef, allSchemas).schema
    const properties = schema.properties as Record<string, unknown> | undefined
    if (!properties) continue

    const required = (schema.required as string[]) ?? []
    for (const [propName, prop] of Object.entries(properties)) {
      const p = prop as Record<string, unknown>
      const path = multiSchema ? `${schemaName}.${propName}` : propName
      const display = resolveSchema(p, allSchemas).schema
      const field = buildFieldNode(propName, path, display, required)
      const children = childrenFor(p, allSchemas, path)
      if (children) field.children = children
      fields.push(field)
    }
  }

  for (const [name, schemaDef] of inlineSchemas) {
    fields.push(...parseSchemaDefinition(name, schemaDef, allSchemas))
  }

  return buildSchema(extractSchemaName(spec), fields)
}

export interface OperationSchemas {
  names: string[]
  inlineSchemas: Map<string, Record<string, unknown>>
}

function resolvePaginatedSchemaName(
  schemaName: string,
  allSchemas: Record<string, unknown>,
): string {
  const schema = allSchemas[schemaName] as Record<string, unknown> | undefined
  if (!schema) return schemaName
  const props = schema.properties as Record<string, unknown> | undefined
  if (!props) return schemaName
  if (!('results' in props && 'count' in props)) return schemaName
  if (!('previousPage' in props || 'nextPage' in props)) return schemaName
  const results = props.results as Record<string, unknown> | undefined
  if (!results || results.type !== 'array') return schemaName
  const items = results.items as Record<string, unknown> | undefined
  if (!items || typeof items.$ref !== 'string') return schemaName
  const innerName = refName(items.$ref)
  return innerName && innerName in allSchemas ? innerName : schemaName
}

type JsonObject = Record<string, unknown>

function isObject(v: unknown): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** Follow a local $ref to a shared response, request body or parameter. */
function followRef(value: unknown, spec: JsonObject): unknown {
  let current = value
  // The limit only guards against references that point at each other.
  for (let i = 0; i < 10 && isObject(current) && typeof current.$ref === 'string'; i++) {
    if (!current.$ref.startsWith('#/')) return undefined
    current = current.$ref
      .slice(2)
      .split('/')
      .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'))
      .reduce<unknown>((node, key) => (isObject(node) ? node[key] : undefined), spec)
  }
  return current
}

/** The schemas of a request or response body: per media type, or directly in Swagger 2. */
function bodySchemas(body: unknown, spec: JsonObject): unknown[] {
  const b = followRef(body, spec)
  if (!isObject(b)) return []
  if (!isObject(b.content)) return [b.schema]
  return Object.values(b.content).map((mediaType) =>
    isObject(mediaType) ? mediaType.schema : undefined,
  )
}

/**
 * Collect what a body schema is made of: a component by name, an inline object
 * under `inlineName`. A list counts as its items, a choice as all its options.
 */
function collectSchemas(
  schema: unknown,
  allSchemas: JsonObject,
  inlineName: string,
  acc: { names: Set<string>; inlineSchemas: Map<string, JsonObject> },
  visitedRefs: ReadonlySet<string> = new Set(),
): void {
  if (!isObject(schema)) return
  const collect = (s: unknown, visited = visitedRefs) =>
    collectSchemas(s, allSchemas, inlineName, acc, visited)

  if (typeof schema.$ref === 'string') {
    const name = refName(schema.$ref)
    if (!name || !(name in allSchemas) || visitedRefs.has(name)) return
    const target = allSchemas[name]
    if (isObject(target) && target.type === 'array') {
      collect(target, new Set(visitedRefs).add(name))
    } else {
      acc.names.add(resolvePaginatedSchemaName(name, allSchemas))
    }
    return
  }
  if (schema.type === 'array') return collect(schema.items)

  const options = schema.anyOf ?? schema.oneOf
  if (!schema.properties && Array.isArray(options)) return options.forEach((o) => collect(o))
  // A lone allOf only adds e.g. a description to the schema it refers to.
  if (!schema.properties && Array.isArray(schema.allOf) && schema.allOf.length === 1) {
    return collect(schema.allOf[0])
  }
  // The first media type wins; the others nearly always describe the same body.
  if ((schema.properties || schema.allOf) && !acc.inlineSchemas.has(inlineName)) {
    acc.names.add(inlineName)
    acc.inlineSchemas.set(inlineName, schema)
  }
}

export function schemasByOperation(
  spec: unknown,
  method: 'get' | 'post',
  role: 'response' | 'request',
): OperationSchemas {
  const empty: OperationSchemas = { names: [], inlineSchemas: new Map() }
  if (!spec || typeof spec !== 'object') return empty
  const s = spec as Record<string, unknown>
  const paths = s.paths as Record<string, unknown> | undefined
  if (!paths) return empty

  const allSchemas: Record<string, unknown> =
    ((s.components as Record<string, unknown>)?.schemas as Record<string, unknown>) ??
    (s.definitions as Record<string, unknown>) ??
    {}

  const acc = {
    names: new Set<string>(),
    inlineSchemas: new Map<string, Record<string, unknown>>(),
  }

  for (const [pathKey, pathItem] of Object.entries(paths)) {
    if (!pathItem || typeof pathItem !== 'object') continue
    const item = pathItem as Record<string, unknown>
    const operation = item[method] as Record<string, unknown> | undefined
    if (!operation) continue

    // Becomes the first part of field paths, where a dot separates the parts.
    const operationName = `${method.toUpperCase()} ${pathKey}`.replace(/\./g, '_')

    if (role === 'response') {
      const responses = operation.responses as Record<string, unknown> | undefined
      if (!responses) continue
      for (const [statusCode, response] of Object.entries(responses)) {
        if (!statusCode.startsWith('2')) continue
        for (const schema of bodySchemas(response, s)) {
          collectSchemas(schema, allSchemas, `${operationName} (${statusCode})`, acc)
        }
      }
    } else {
      // The Dutch API standard for searching with POST: its body has search
      // parameters, not data to write.
      if (pathKey.endsWith('/_zoek')) continue
      // Swagger 2 has the request body among the parameters.
      const parameters = Array.isArray(operation.parameters) ? operation.parameters : []
      const bodyParameter = parameters
        .map((p) => followRef(p, s))
        .find((p) => isObject(p) && p.in === 'body')
      for (const schema of bodySchemas(operation.requestBody ?? bodyParameter, s)) {
        collectSchemas(schema, allSchemas, operationName, acc)
      }
    }
  }

  return { names: [...acc.names], inlineSchemas: acc.inlineSchemas }
}

function parseSchemaDefinition(
  schemaName: string,
  schemaDef: Record<string, unknown>,
  allSchemas: Record<string, unknown>,
): SchemaFieldNode[] {
  const resolved = resolveSchema(schemaDef, allSchemas).schema
  const properties = resolved.properties as Record<string, unknown> | undefined
  if (!properties) return []

  const required = (resolved.required as string[]) ?? []
  const fields: SchemaFieldNode[] = []

  for (const [propName, prop] of Object.entries(properties)) {
    const p = prop as Record<string, unknown>
    const path = `${schemaName}.${propName}`
    const display = resolveSchema(p, allSchemas).schema
    const field = buildFieldNode(propName, path, display, required)
    const children = childrenFor(p, allSchemas, path)
    if (children) field.children = children
    fields.push(field)
  }

  return fields
}

export function parseOpenApiSchemaForName(
  spec: unknown,
  schemaName: string,
  inlineSchemas: Map<string, Record<string, unknown>> = new Map(),
): Schema {
  if (!spec || typeof spec !== 'object') return buildSchema(schemaName, [])
  const s = spec as Record<string, unknown>

  const allSchemas: Record<string, unknown> =
    ((s.components as Record<string, unknown>)?.schemas as Record<string, unknown>) ??
    (s.definitions as Record<string, unknown>) ??
    {}

  const schemaDef =
    inlineSchemas.get(schemaName) ?? (allSchemas[schemaName] as Record<string, unknown> | undefined)

  if (!schemaDef) return buildSchema(schemaName, [])

  return buildSchema(schemaName, parseSchemaDefinition(schemaName, schemaDef, allSchemas))
}
