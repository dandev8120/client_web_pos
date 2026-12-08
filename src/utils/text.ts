/** Convert supported scalar data; invalid records must not display as [object Object]. */
export function scalarText(value: unknown, fallback = ''): string {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint' || typeof value === 'boolean')
    return String(value);
  return fallback;
}

/** Linear trimming for URL bases and generated file names, including long invalid input. */
export function trimEdgeCharacter(value: string, character: string): string {
  let start = 0;
  let end = value.length;
  while (start < end && value[start] === character) start++;
  while (end > start && value[end - 1] === character) end--;
  return value.slice(start, end);
}

export function trimTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === '/') end--;
  return value.slice(0, end);
}

/** Group digit text without numeric coercion or lookahead backtracking. */
export function formatThousands(value: string | number | undefined): string {
  const text = scalarText(value);
  return text.replace(/\d+/g, (digits, offset: number) => {
    const groups: string[] = [];
    const first = digits.length % 3 || 3;
    groups.push(digits.slice(0, first));
    for (let index = first; index < digits.length; index += 3) groups.push(digits.slice(index, index + 3));
    const prefix = offset > 0 && /\w/.test(text[offset - 1]) && digits.length % 3 === 0;
    if (prefix) return ',' + groups.join(',');
    return groups.join(',');
  });
}

/** Match the existing email shape without overlapping greedy domain expressions. */
export function isEmailAddress(value: string): boolean {
  const separator = value.indexOf('@');
  if (separator < 1 || separator !== value.lastIndexOf('@') || /\s/.test(value)) return false;
  return value.slice(separator + 2, -1).includes('.');
}

/** Preserve duplicate rows while keeping keys stable when unrelated rows move. */
export function keyedEntries<T>(items: readonly T[], identity: (item: T) => string) {
  const occurrences = new Map<string, number>();
  return items.map((item) => {
    const id = identity(item);
    const occurrence = occurrences.get(id) ?? 0;
    occurrences.set(id, occurrence + 1);
    return { item, key: JSON.stringify([id, occurrence]) };
  });
}
