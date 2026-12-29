import * as yaml from 'js-yaml'
import { EMPTY_SCHEMA, type Schema } from '@/domain/schema'
import type { MappingSide } from '@/domain/coupling'
import type { SchemaSnapshot } from '@/api/resources'
import type { ExportedSchema } from './exportSerializer'
import { ImportFormatError } from './importDeserializer'
import {
  parseOpenApiSchema,
  parseOpenApiSchemaFiltered,
  schemasByOperation,
  type OperationSchemas,
} from './openApiParser'
import { buildSchemaFromFields } from './schemaFromFields'

/**
 * Parse a spec and also build the part shown on this side, so that a spec that
 * can't be shown is refused here instead of breaking the app once it is stored.
 */
function createSnapshot(rawSpec: unknown, side: MappingSide): SchemaSnapshot {
  const snapshot = { schema: parseOpenApiSchema(rawSpec), rawSpec }
  displayedSchemaOf(snapshot, side)
  return snapshot
}

/** Parse the text of a YAML or JSON OpenAPI spec. Throws a user-facing (Dutch) error. */
export function parseSpecContent(content: string, side: MappingSide): SchemaSnapshot {
  let spec: unknown
  try {
    spec = yaml.load(content)
  } catch {
    throw new Error('Ongeldig bestand: geen geldige YAML, JSON of OpenAPI-spec')
  }
  try {
    return createSnapshot(spec, side)
  } catch (e) {
    // The parser trips over a malformed spec with a technical (English) error.
    if (e instanceof TypeError || e instanceof RangeError) {
      throw new Error('Ongeldig bestand: de OpenAPI-spec bevat een onjuist opgebouwd schema')
    }
    throw e
  }
}

export async function fetchSpec(url: string, side: MappingSide): Promise<SchemaSnapshot> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Kon URL niet ophalen (${response.status})`)
  return parseSpecContent(await response.text(), side)
}

/** The schemas the side reads from (GET responses) or writes to (POST requests). */
function operationSchemas(rawSpec: unknown, side: MappingSide): OperationSchemas {
  return side === 'source'
    ? schemasByOperation(rawSpec, 'get', 'response')
    : schemasByOperation(rawSpec, 'post', 'request')
}

/** The part of a loaded spec that can be coupled on this side. */
export function displayedSchemaOf(snapshot: SchemaSnapshot, side: MappingSide): Schema {
  if (!snapshot.rawSpec) return snapshot.schema
  const { names, inlineSchemas } = operationSchemas(snapshot.rawSpec, side)
  return names.length === 0
    ? EMPTY_SCHEMA
    : parseOpenApiSchemaFiltered(snapshot.rawSpec, names, inlineSchemas)
}

/**
 * The schema an import file describes. `loaded` is the matching schema that is
 * loaded now, if any: an older export can hold only the schema's URL, which we
 * don't fetch (the spec may have changed since), so the user has to load it first.
 */
export function snapshotFromExport(
  exported: ExportedSchema,
  label: 'bronschema' | 'doelschema',
  loaded: SchemaSnapshot | undefined,
): SchemaSnapshot {
  if (exported.openApiSpec !== undefined) {
    try {
      return createSnapshot(exported.openApiSpec, label === 'bronschema' ? 'source' : 'target')
    } catch {
      throw new ImportFormatError(
        `de OpenAPI-specificatie van het ${label} "${exported.name}" is ongeldig.`,
      )
    }
  }
  if (exported.fields) {
    return { schema: buildSchemaFromFields(exported.name, exported.fields), rawSpec: null }
  }
  if (loaded) return loaded
  throw new ImportFormatError(
    `dit oudere bestand bevat geen ${label}. Laad eerst het ${label} "${exported.name}" en importeer het bestand daarna opnieuw.`,
  )
}
