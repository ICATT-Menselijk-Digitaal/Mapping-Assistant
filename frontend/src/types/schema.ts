export type DataType = 'string' | 'number' | 'boolean' | 'date' | 'object' | 'array' | 'unknown'

/** How a date is written: 2026-12-29 (`date`) or 2026-12-29T09:30:00Z (`date-time`). */
export type DateNotation = 'date' | 'date-time'

export interface SchemaField {
  id: string
  name: string
  path: string // dot-notation, e.g. "address.city"
  dataType: DataType
  required: boolean
  // Filled by the system itself: only in responses, never sent in a request.
  readOnly?: boolean
  maxLength?: number
  // The OpenAPI `format` of a date field. Absent on fields from an older export
  // that carried no spec: then the notation is unknown.
  dateNotation?: DateNotation
  description?: string
  // Allowed values when the OpenAPI property declares `enum`. Presence of a
  // non-empty array is what marks a field as enum-typed; dataType stays the
  // base scalar (e.g. 'string') so sorting/display logic doesn't need a new
  // branch.
  enumValues?: string[]
  // The loaded API spec this field belongs to. Only set on target fields, where
  // several specs are merged into one schema (see domain/targetSpecs.ts).
  specId?: string
}

export interface SourceSystem {
  id: string
  name: string
  description?: string
}

export interface SourceSchema {
  id: string
  sourceSystemId: string
  name: string
  fields: SchemaField[]
}

export interface TargetSystem {
  id: string
  name: string
  description?: string
}

export interface TargetSchema {
  id: string
  targetSystemId: string
  name: string
  fields: SchemaField[]
}
