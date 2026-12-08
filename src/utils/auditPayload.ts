const SECRET_KEY = /(password|passwd|secret|token|authorization|cookie|credential|api[-_]?key)/i;

export function auditPayload(value: unknown): string {
  let source = value;
  if (typeof FormData !== 'undefined' && source instanceof FormData) {
    const fields: Record<string, unknown[]> = Object.create(null);
    source.forEach((item, key) => {
      const field = typeof item === 'string' ? item : { fileName: item.name, contentType: item.type, bytes: item.size };
      fields[key] ??= [];
      fields[key].push(field);
    });
    source = fields;
  } else if (typeof URLSearchParams !== 'undefined' && source instanceof URLSearchParams) {
    const fields: Record<string, string[]> = Object.create(null);
    source.forEach((item, key) => {
      fields[key] ??= [];
      fields[key].push(item);
    });
    source = fields;
  } else if (typeof Blob !== 'undefined' && source instanceof Blob) {
    source = { contentType: source.type, bytes: source.size, binary: true };
  }
  if (typeof source === 'string') {
    try {
      source = JSON.parse(source);
    } catch {
      return source as string;
    }
  }
  const ancestors: object[] = [];
  return JSON.stringify(source, function (key, item: unknown) {
    if (SECRET_KEY.test(key)) return undefined;
    if (typeof item === 'bigint') return item.toString();
    if (!item || typeof item !== 'object') return item;
    while (ancestors.length && ancestors.at(-1) !== this) ancestors.pop();
    if (ancestors.includes(item)) return '[Circular reference]';
    ancestors.push(item);
    return item;
  }) ?? '';
}

/** Axios and browser headers use different representations. Keep useful fields, never credentials. */
export function auditHeaders(headers: unknown): Record<string, string> {
  if (!headers || typeof headers !== 'object') return {};
  const raw =
    typeof (headers as { toJSON?: unknown }).toJSON === 'function'
      ? (headers as { toJSON(): Record<string, unknown> }).toJSON()
      : headers;
  const result: Record<string, string> = {};
  const entries = typeof Headers !== 'undefined' && raw instanceof Headers ? [...raw.entries()] : Object.entries(raw);
  for (const [key, value] of entries) {
    if (value === undefined || value === null || value === false || typeof value === 'function') continue;
    if (SECRET_KEY.test(key)) continue;
    else if (Array.isArray(value)) result[key] = value.join(', ');
    else result[key] = String(value);
  }
  return result;
}
