import type { UserGrantTransferRow } from '@/types/accessControlContracts';
import { parseCsvRows, stringifyCsvRows } from '@/utils/csv';

const USER_GRANT_HEADERS = ['username', 'function_codes'] as const;

export class UserGrantCsvError extends Error {
  constructor(
    public readonly code: 'format' | 'header' | 'row' | 'duplicate' | 'empty' | 'function',
    public readonly value = '',
  ) {
    super(`Invalid user grants CSV: ${code}`);
    this.name = 'UserGrantCsvError';
  }
}

function decodeTransferCell(value: string): string {
  return /^'(?:'|\s*[=+\-@])/.test(value) ? value.slice(1) : value;
}

export function createUserGrantCsv(rows: readonly UserGrantTransferRow[]): string {
  const encode = (value: string) => (value.startsWith("'") ? "'" + value : value);
  return stringifyCsvRows([
    [...USER_GRANT_HEADERS],
    ...rows.map((row) => [encode(row.username), encode(row.functionCodes.join(';'))]),
  ]);
}

export function parseUserGrantCsv(text: string): UserGrantTransferRow[] {
  let rows: string[][];
  try {
    rows = parseCsvRows(text);
  } catch {
    throw new UserGrantCsvError('format');
  }
  if (!rows.length) throw new UserGrantCsvError('empty');
  const header = rows[0].map((value) => value.trim().toLowerCase());
  if (
    header.length !== USER_GRANT_HEADERS.length ||
    header.some((value, index) => value !== USER_GRANT_HEADERS[index])
  ) {
    throw new UserGrantCsvError('header');
  }
  if (rows.length === 1) throw new UserGrantCsvError('empty');
  const usernames = new Set<string>();
  return rows.slice(1).map((row, index) => {
    const username = decodeTransferCell(row[0] ?? '').trim();
    if (row.length !== USER_GRANT_HEADERS.length || !username || /[\r\n]/.test(username)) {
      throw new UserGrantCsvError('row', String(index + 2));
    }
    const key = username.toLowerCase();
    if (usernames.has(key)) throw new UserGrantCsvError('duplicate', username);
    usernames.add(key);
    const functionCodes = [
      ...new Set(
        decodeTransferCell(row[1])
          .split(';')
          .map((code) => code.trim().toUpperCase())
          .filter(Boolean),
      ),
    ];
    return { username, functionCodes };
  });
}
