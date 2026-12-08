import type { ColumnType } from 'antd/es/table';

/** Opt-in for immutable records. A new renderer creates a new cache, so closures stay current. */
export const cacheCellRendering = <T extends object>(
  render: NonNullable<ColumnType<T>['render']>,
  resolveRecord: (record: T) => T = (record) => record,
) => {
  const cache = new WeakMap<T, { value: unknown; index: number; result: ReturnType<typeof render> }>();
  const cachedRender: NonNullable<ColumnType<T>['render']> = (value, record, index) => {
    const source = resolveRecord(record);
    const previous = cache.get(source);
    if (previous && Object.is(previous.value, value) && previous.index === index) return previous.result;
    const result = render(value, record, index);
    cache.set(source, { value, index, result });
    return result;
  };
  return {
    render: cachedRender,
    shouldCellUpdate: (record: T, previous: T) =>
      !cache.has(resolveRecord(record)) || !sameRecordValues(record, previous),
  };
};

/** Ant Design shallow-clones records during filtering. Reuse only unchanged source records. */
export const sameRecordValues = <T extends object>(source: T, record: T): boolean => {
  if (source === record) return true;
  const keys = Object.keys(source) as (keyof T)[];
  return keys.length === Object.keys(record).length && keys.every((key) => Object.is(source[key], record[key]));
};
