import type { ColumnType } from 'antd/es/table';

/** Opt-in for immutable records. A new renderer creates a new cache, so closures stay current. */
export const cacheCellRender = <T extends object>(render: NonNullable<ColumnType<T>['render']>, resolveRecord: (record: T) => T = record => record): NonNullable<ColumnType<T>['render']> => {
  const cache = new WeakMap<T, { value: unknown; index: number; result: ReturnType<typeof render> }>();
  return (value, record, index) => {
    const source = resolveRecord(record);
    const previous = cache.get(source);
    if (previous && Object.is(previous.value, value) && previous.index === index) return previous.result;
    const result = render(value, record, index);
    cache.set(source, { value, index, result });
    return result;
  };
};

/** Ant Design shallow-clones records during filtering. Reuse only unchanged source records. */
export const sameRecordValues = <T extends object>(source: T, record: T): boolean => {
  if (source === record) return true;
  const keys = Object.keys(source) as (keyof T)[];
  return keys.length === Object.keys(record).length && keys.every(key => Object.is(source[key], record[key]));
};
