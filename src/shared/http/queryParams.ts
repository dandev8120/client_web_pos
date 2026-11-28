/** Repeat array keys and omit only top-level null/undefined, matching the API contract. */
export function serializeQueryParams(values?: Readonly<Record<string, unknown>> | null): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values || {})) {
    if (value === undefined || value === null) continue;
    for (const item of Array.isArray(value) ? value : [value]) query.append(key, String(item));
  }
  return query.toString();
}
