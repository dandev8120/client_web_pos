export function readQueryNumber(params: URLSearchParams, key: string): number | undefined {
  const value = params.get(key);
  return value === null || value === '' ? undefined : Number(value);
}

/** Preserve multi-value filters and the existing single-value URL aliases. */
export function readQueryList(params: URLSearchParams, key: string, legacyKey?: string): string[] | undefined {
  const value = params.get(key);
  if (value)
    return value
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
  const legacy = legacyKey ? params.get(legacyKey) : null;
  return legacy ? [legacy] : undefined;
}
