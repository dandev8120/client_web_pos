export type Metric = { name: string; labels: Record<string, string>; value: number };

/** Parses chart samples in linear passes, including malformed or very long input. */
export function parsePrometheus(text: string): Metric[] {
  const metrics: Metric[] = [];
  for (const line of text.split(/\r?\n/)) {
    const parts = splitMetricLine(line);
    if (!parts) continue;
    const value = parseSampleValue(parts.sample);
    if (value !== null) metrics.push({ name: parts.name, labels: parseMetricLabels(parts.labels), value });
  }
  return metrics;
}

function splitMetricLine(line: string) {
  if (!line || line.startsWith('#')) return null;
  const labelStart = line.indexOf('{');
  const labelEnd = labelStart >= 0 ? line.lastIndexOf('}') : -1;
  if (labelStart >= 0 && labelEnd < labelStart) return null;
  const nameEnd = labelStart >= 0 ? labelStart : line.search(/\s/);
  if (nameEnd < 1) return null;
  const name = line.slice(0, nameEnd);
  if (!/^[\w:]+$/.test(name)) return null;
  const sampleStart = labelEnd >= 0 ? labelEnd + 1 : nameEnd;
  if (!/\s/.test(line[sampleStart] ?? '')) return null;
  return { name, labels: labelStart >= 0 ? line.slice(labelStart + 1, labelEnd) : '', sample: line.slice(sampleStart) };
}

function parseSampleValue(sample: string): number | null {
  const parts = sample.trim().split(/\s+/);
  if (parts.length > 2 || (parts.length === 2 && !/^\d+$/.test(parts[1]))) return null;
  // Number validates decimal/exponent syntax; this check excludes hexadecimal and other forms.
  if (!/^[+\d.eE-]+$/.test(parts[0])) return null;
  const value = Number(parts[0]);
  return Number.isFinite(value) ? value : null;
}

function parseMetricLabels(text: string): Record<string, string> {
  const labels: Record<string, string> = {};
  const pattern = /([\w:]+)="((?:\\.|[^"\\])*)"/y;
  let cursor = 0;
  while (cursor < text.length) {
    while (cursor < text.length && /[\s,]/.test(text[cursor])) cursor++;
    pattern.lastIndex = cursor;
    const label = pattern.exec(text);
    if (!label) break;
    labels[label[1]] = label[2].replace(/\\([\\"n])/g, (_, char: string) => (char === 'n' ? '\n' : char));
    cursor = pattern.lastIndex;
  }
  return labels;
}
