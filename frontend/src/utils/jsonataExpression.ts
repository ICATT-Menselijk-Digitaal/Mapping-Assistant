import jsonata from 'jsonata'

// Words JSONata reads as operators or literals instead of as a field name.
const RESERVED = new Set(['and', 'or', 'in', 'true', 'false', 'null', 'function'])

/**
 * A field path as a JSONata reference. Names with a dash, space or other
 * special character (`zaak-type`, `GET /zaken (200)`) need backticks: without
 * them JSONata reads `zaak-type` as a subtraction.
 */
export function jsonataPath(path: string): string {
  return path
    .split('.')
    .map((name) =>
      /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !RESERVED.has(name) ? name : `\`${name}\``,
    )
    .join('.')
}

/** The syntax error in `expression`, or null when it is valid JSONata. */
export function jsonataSyntaxError(expression: string): string | null {
  try {
    jsonata(expression)
    return null
  } catch (e) {
    // jsonata throws plain objects, not Error instances.
    const message = (e as { message?: unknown } | null)?.message
    return typeof message === 'string' ? message : String(e)
  }
}
