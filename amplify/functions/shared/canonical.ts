type Json = null | boolean | number | string | Json[] | { [key: string]: Json }

/**
 * Deterministic JSON: object keys sorted, no whitespace, undefined members dropped.
 * The same value always yields the same bytes, so its SHA-256 can identify it and a signature over it
 * can be checked by anyone who rebuilds it. No Node.js imports: the browser verify page uses this file.
 */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(normalise(value))
}

function normalise(value: unknown): Json {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return value
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('canonicalJson: non-finite number')
    return value
  }
  if (Array.isArray(value)) return value.map((v) => (v === undefined ? null : normalise(v)))
  if (typeof value === 'object') {
    const out: { [key: string]: Json } = {}
    for (const key of Object.keys(value as object).sort()) {
      const v = (value as Record<string, unknown>)[key]
      if (v !== undefined) out[key] = normalise(v)
    }
    return out
  }
  throw new Error(`canonicalJson: unsupported type ${typeof value}`)
}
