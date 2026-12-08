/** Read legacy JSON strings and keep JSON bodies structured in new events. */
export function auditPreview(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}
