const MAX_CHARACTERS = 65_536;
const MAX_VALUES = 2_000;
const MAX_DEPTH = 12;
const SECRET_KEY = /(password|passwd|secret|token|authorization|cookie|credential)/i;
const OMITTED = '[Audit limit reached]';

/** Limit traversal before allocating copies of large catalog/search responses. */
export function auditPayload(value: unknown): { body: unknown; json: string | undefined } {
  let remaining = MAX_CHARACTERS;
  let values = MAX_VALUES;
  const seen = new WeakSet<object>();
  function visit(input: unknown, depth: number): unknown {
    if (--values < 0 || remaining <= 0 || depth > MAX_DEPTH) return OMITTED;
    if (typeof input === 'string') {
      if (input.length > remaining) { remaining = 0; return OMITTED; }
      remaining -= input.length;
      return input;
    }
    if (input === null || typeof input !== 'object') return input;
    if (seen.has(input)) return '[Circular reference]';
    seen.add(input);
    return Array.isArray(input) ? visitArray(input, depth) : visitRecord(input, depth);
  }
  function visitArray(input: unknown[], depth: number): unknown[] {
    const result: unknown[] = [];
    for (const item of input) {
      if (values <= 0 || remaining <= 0) { result.push(OMITTED); break; }
      result.push(visit(item, depth + 1));
    }
    return result;
  }
  function visitRecord(input: object, depth: number): Record<string, unknown> {
    const output: Record<string, unknown> = Object.create(null);
    for (const key in input) {
      if (!Object.hasOwn(input, key)) continue;
      if (values <= 0 || remaining <= 0) { output.auditLimit = OMITTED; break; }
      remaining -= key.length;
      if (SECRET_KEY.test(key)) { values--; output[key] = '[MASKED]'; }
      else output[key] = visit((input as Record<string, unknown>)[key], depth + 1);
    }
    return output;
  }
  let source = value;
  if (typeof source === 'string' && source.length <= MAX_CHARACTERS) {
    try { source = JSON.parse(source); } catch { /* Plain text is also supported. */ }
  }
  const body = visit(source, 0);
  const json = JSON.stringify(body);
  if (json && json.length > MAX_CHARACTERS) return { body: `${json.slice(0, MAX_CHARACTERS)}…[truncated]`, json: undefined };
  return { body, json };
}
