import * as yaml from 'js-yaml'
import { EMPTY_SCHEMA, type Schema } from '@/domain/schema'
import type { MappingSide } from '@/domain/coupling'
import type { SchemaSnapshot } from '@/api/resources'
import type { ExportedSchema } from './exportSerializer'
import { ImportFormatError } from './importDeserializer'
import { parseOpenApiSchema, parseOpenApiSchemaFiltered, schemasByOperation } from './openApiParser'
import { buildSchemaFromFields } from './schemaFromFields'

/** Parse the text of a YAML or JSON OpenAPI spec. Throws a user-facing (Dutch) error. */
export function parseSpecContent(content: string): SchemaSnapshot {
  let spec: unknown
  try {
    spec = yaml.load(content)
  } catch {
    throw new Error('Ongeldig bestand: geen geldige YAML, JSON of OpenAPI-spec')
  }
  return { schema: parseOpenApiSchema(spec), rawSpec: spec }
}

export async function fetchSpec(url: string): Promise<SchemaSnapshot> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Kon URL niet ophalen (${response.status})`)
  return parseSpecContent(await response.text())
}

/** The schema names the side reads from (GET responses) or writes to (POST requests). */
export function operationSchemaNames(rawSpec: unknown, side: MappingSide): string[] {
  return side === 'source'
    ? schemasByOperation(rawSpec, 'get', 'response').names
    : schemasByOperation(rawSpec, 'post', 'request').names
}

/** The part of a loaded spec that can be coupled on this side. */
export function displayedSchemaOf(snapshot: SchemaSnapshot, side: MappingSide): Schema {
  if (!snapshot.rawSpec) return snapshot.schema
  const names = operationSchemaNames(snapshot.rawSpec, side)
  return names.length === 0 ? EMPTY_SCHEMA : parseOpenApiSchemaFiltered(snapshot.rawSpec, names)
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
      return { schema: parseOpenApiSchema(exported.openApiSpec), rawSpec: exported.openApiSpec }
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
