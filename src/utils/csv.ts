export function stringifyCsvRows(rows: readonly (readonly string[])[]): string {
  return (
    '\uFEFF' +
    rows
      .map((row) =>
        row
          .map((value) => {
            const text = /^\s*[=+\-@]/.test(value) ? "'" + value : value;
            return `"${text.replaceAll('"', '""')}"`;
          })
          .join(','),
      )
      .join('\r\n')
  );
}

export function parseCsvRows(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let closedQuote = false;
  const pushRow = () => {
    row.push(field);
    if (row.some((value) => value.trim())) rows.push(row);
    row = [];
    field = '';
    closedQuote = false;
  };
  const readQuotedCharacter = (character: string, index: number): number => {
    if (character !== '"') {
      field += character;
      return index;
    }
    if (source[index + 1] === '"') {
      field += '"';
      return index + 1;
    }
    quoted = false;
    closedQuote = true;
    return index;
  };
  const finishRow = (index: number): number => {
    pushRow();
    return source[index] === '\r' && source[index + 1] === '\n' ? index + 1 : index;
  };
  let index = 0;
  while (index < source.length) {
    const character = source[index];
    if (quoted) {
      index = readQuotedCharacter(character, index);
    } else if (character === ',') {
      row.push(field);
      field = '';
      closedQuote = false;
    } else if (character === '\n' || character === '\r') {
      index = finishRow(index);
    } else if (character === '"' && !field && !closedQuote) {
      quoted = true;
    } else if (closedQuote || character === '"') {
      throw new Error('Invalid CSV quoting.');
    } else field += character;
    index++;
  }
  if (quoted) throw new Error('Unclosed CSV field.');
  if (field || row.length || closedQuote) pushRow();
  return rows;
}
