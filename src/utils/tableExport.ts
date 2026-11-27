import React from 'react';
import type { ColumnType, FilterValue, SorterResult } from 'antd/es/table/interface';

export interface TableViewState<T> {
  filters: Record<string, FilterValue | null>;
  sorter: SorterResult<T> | SorterResult<T>[];
}

export function tableViewRows<T>(source: readonly T[], columns: ColumnType<T>[], state?: TableViewState<T>): T[] {
  let rows = [...source];
  for (const column of columns) {
    const key = String(column.key ?? column.dataIndex);
    const values = state && key in state.filters ? state.filters[key] : column.filteredValue ?? column.defaultFilteredValue;
    if (values?.length && column.onFilter) rows = rows.filter(row => values.some(value => column.onFilter!(value, row)));
  }
  let active: SorterResult<T>[];
  if (state) active = Array.isArray(state.sorter) ? state.sorter : [state.sorter];
  else active = columns.filter(column => column.sortOrder ?? column.defaultSortOrder)
    .map(column => ({ column, order: column.sortOrder ?? column.defaultSortOrder }));
  const sorters = active.filter(sorter => sorter.order && sorter.column?.sorter).sort((a, b) => {
    const priority = (column?: ColumnType<T>) => typeof column?.sorter === 'object' ? column.sorter.multiple ?? 0 : 0;
    return priority(b.column) - priority(a.column);
  });
  if (sorters.length) rows.sort((a, b) => {
    for (const sorter of sorters) {
      const definition = sorter.column!.sorter;
      let compare;
      if (typeof definition === 'function') compare = definition;
      else if (typeof definition === 'object') compare = definition.compare;
      const result = compare?.(a, b, sorter.order) ?? 0;
      if (result) return sorter.order === 'descend' ? -result : result;
    }
    return 0;
  });
  return rows;
}

export function tableText(value: unknown): string {
  if (value == null || typeof value === 'boolean') return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint') return String(value);
  if (Array.isArray(value)) return value.map(tableText).filter(Boolean).join(' ');
  if (React.isValidElement<{ children?: React.ReactNode }>(value)) return tableText(value.props.children);
  return '';
}

export function tableCsv(rows: unknown[][]): string {
  return '\uFEFF' + rows.map(row => row.map(value => {
    let text = tableText(value);
    if (/^\s*[=+\-@]/.test(text)) text = "'" + text;
    return `"${text.replaceAll('"', '""')}"`;
  }).join(',')).join('\r\n');
}

export function downloadTableCsv(rows: unknown[][], fileName: string) {
  const url = URL.createObjectURL(new Blob([tableCsv(rows)], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadTableData(rows: unknown[][], fileName: string, format: 'excel' | 'csv') {
  if (format === 'csv') { downloadTableCsv(rows, `${fileName}.csv`); return; }
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  const data = rows.map((row, index) => row.map(value => ({ value: tableText(value), type: String,
    ...(index === 0 ? { fontWeight: 'bold' as const } : {}) })));
  await writeExcelFile(data, { stickyRowsCount: 1 }).toFile(`${fileName}.xlsx`);
}
