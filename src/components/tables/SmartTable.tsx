import React, { useState, useMemo } from 'react';
import { PAGE_TOUR_TARGETS } from '@/constants/pageTours';
import {
  Table,
  Button,
  Dropdown,
  Popover,
  Checkbox,
  Space,
  Input,
  Typography,
  Badge,
  Divider,
  Empty,
  Grid,
} from 'antd';
import type { TableProps, MenuProps } from 'antd';
import type { ColumnType } from 'antd/es/table';
import type { FilterDropdownProps } from 'antd/es/table/interface';
import { SettingOutlined, SearchOutlined, DeleteOutlined, DownloadOutlined } from '@ant-design/icons';
import { motion, AnimatePresence } from 'motion/react';
import { DndContext, DragEndEvent, PointerSensor, useSensor, useSensors, closestCenter } from '@dnd-kit/core';
import { arrayMove, SortableContext, horizontalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import { useTranslation } from 'react-i18next';
import { message } from '@/components/feedback/toastMessage';
import '@/components/tables/SmartTable.css';
import { cacheCellRendering, sameRecordValues } from '@/components/tables/smartTablePerformance';
import { SmartHeaderCell, type SmartHeaderCellProps } from '@/components/tables/SmartTableHeader';
import { autoFitColumnWidth, columnWidth, measuredColumnWidths } from '@/components/tables/smartTableSizing';
import { downloadTableData, tableText, tableViewRows, type TableViewState } from '@/components/tables/tableExport';

const TableElementContext = React.createContext<{ width?: number; component: React.ElementType }>({ component: 'table' });

function SmartTableElement({ style, ...props }: React.ComponentPropsWithRef<'table'>) {
  const { width, component: Component } = React.useContext(TableElementContext);
  return <Component {...props} style={width === undefined ? style : { ...style, width, minWidth: width }} />;
}

export type SmartTableExportFormat = 'csv' | 'excel' | 'pdf';

function ColumnSearchDropdown({
  title,
  setSelectedKeys,
  selectedKeys,
  confirm,
  clearFilters,
  close,
}: Readonly<FilterDropdownProps & { title: string }>) {
  const { t } = useTranslation();
  return (
    <div style={{ padding: 8 }}>
      <Input
        placeholder={t('search_col', { title })}
        value={selectedKeys[0]}
        onChange={(event) => setSelectedKeys(event.target.value ? [event.target.value] : [])}
        onKeyDown={(event) => event.stopPropagation()}
        onPressEnter={() => confirm()}
        style={{ marginBottom: 8, display: 'block' }}
      />
      <Space>
        <Button type="primary" onClick={() => confirm()} icon={<SearchOutlined />} size="small" style={{ width: 90 }}>
          {t('search')}
        </Button>
        <Button onClick={() => clearFilters?.()} size="small" style={{ width: 90 }}>
          {t('reset')}
        </Button>
        <Button type="link" size="small" onClick={() => confirm({ closeDropdown: false })}>
          {t('filter')}
        </Button>
        <Button type="link" size="small" onClick={() => close()}>
          {t('close')}
        </Button>
      </Space>
    </div>
  );
}

function renderColumnFilterDropdown(title: string, props: FilterDropdownProps) {
  return <ColumnSearchDropdown {...props} title={title} />;
}

function columnFilterIcon(filtered: boolean) {
  return <SearchOutlined style={{ color: filtered ? '#1677ff' : undefined }} />;
}

interface SortableRowProps extends React.HTMLAttributes<HTMLTableRowElement> {
  'data-row-key': string;
  children?: React.ReactNode;
}

const SortableRow = ({ children, ...props }: SortableRowProps) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: props['data-row-key'],
  });

  const style: React.CSSProperties = {
    ...props.style,
    transform: CSS.Translate.toString(transform),
    transition,
    ...(isDragging ? { position: 'relative', zIndex: 9999 } : {}),
  };

  return (
    <tr {...props} ref={setNodeRef} style={style} {...attributes} {...listeners}>
      {children}
    </tr>
  );
};

export type SmartTableColumn<T> = ColumnType<T> & {
  indexSensitive?: boolean;
  exportable?: boolean;
  exportValue?: (record: T, index: number) => unknown;
  searchable?: boolean;
  resizable?: boolean;
  searchFields?: ColumnType<T>['dataIndex'][];
  /** Searchable display text; when provided, filtering does not invoke the cell renderer. */
  searchText?: (record: T) => unknown;
};

type HeaderColumn<T> = Parameters<NonNullable<ColumnType<T>['onHeaderCell']>>[0] &
  Pick<SmartTableColumn<T>, 'resizable' | 'width'>;

const toSearchableParts = (value: unknown, visited = new WeakSet<object>()): string[] => {
  if (value === undefined || value === null || typeof value === 'boolean') {
    return [];
  }

  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint') {
    return [String(value)];
  }

  if (value instanceof Date) {
    return [value.toISOString()];
  }

  if (Array.isArray(value)) {
    return value.flatMap((item) => toSearchableParts(item, visited));
  }

  if (React.isValidElement(value)) {
    return toSearchableParts((value.props as { children?: React.ReactNode }).children, visited);
  }

  if (typeof value === 'object') {
    if (visited.has(value)) {
      return [];
    }

    visited.add(value);
    return Object.values(value as Record<string, unknown>).flatMap((item) => toSearchableParts(item, visited));
  }

  return [];
};

export interface SmartTableProps<T> extends TableProps<T> {
  columns: SmartTableColumn<T>[];
  extraActions?: React.ReactNode;
  rowDraggable?: boolean;
  /** Records must be replaced when their data changes; renderer/language changes invalidate cell caches. */
  immutableRows?: boolean;
  responsiveExpanded?: boolean;
  onRowDragEnd?: (activeId: string, overId: string) => void;
  selectedRowKeys?: React.Key[];
  onBatchDelete?: (keys: React.Key[], rows: T[]) => unknown;
  onBatchExport?: (
    keys: React.Key[],
    format: SmartTableExportFormat,
    rows: T[],
    columns: SmartTableColumn<T>[],
  ) => unknown;
  allowBatchExport?: boolean;
  batchExportFormats?: SmartTableExportFormat[];
  batchActions?: Array<{
    key: string;
    label: React.ReactNode;
    icon?: React.ReactNode;
    danger?: boolean;
    disabled?: boolean;
    onClick: (keys: React.Key[], rows: T[]) => unknown;
  }>;
}

function getRecordValue<T>(record: T, dataIndex: ColumnType<T>['dataIndex']) {
  if (dataIndex === undefined || dataIndex === null) return undefined;

  const path = Array.isArray(dataIndex) ? dataIndex : [dataIndex];
  return path.reduce<unknown>((current, key) => {
    if (current === undefined || current === null) return undefined;
    return (current as Record<PropertyKey, unknown>)[key as PropertyKey];
  }, record);
}

function tableDimensions<T>(
  columns: SmartTableColumn<T>[],
  scroll: TableProps<T>['scroll'],
  selection: TableProps<T>['rowSelection'],
  expandable: boolean,
  userSized: boolean,
) {
  const totalWidth =
    columns.reduce((sum, column) => sum + (typeof column.width === 'number' ? column.width : 150), 0) +
    (selection ? Number(selection.columnWidth) || 48 : 0) +
    (expandable ? 44 : 0);
  if (!columns.length || !columns.every((column) => typeof column.width === 'number')) return { totalWidth, scroll };
  const minimumWidth = typeof scroll?.x === 'number' ? scroll.x : 0;
  const width = userSized ? totalWidth : Math.max(totalWidth, minimumWidth);
  return { totalWidth, scroll: { ...scroll, x: width } };
}

function SmartTableView<T extends { key?: React.Key; id?: React.Key }>(props: Readonly<SmartTableProps<T>>) {
  const {
    columns: initialColumns,
    extraActions,
    rowDraggable,
    immutableRows = false,
    responsiveExpanded,
    onRowDragEnd,
    selectedRowKeys: providedSelection,
    onBatchDelete,
    onBatchExport,
    allowBatchExport = true,
    batchExportFormats = ['excel', 'csv'],
    batchActions = [],
    ...restProps
  } = props;

  const { t } = useTranslation();
  const screens = Grid.useBreakpoint();
  const [localSelection, setLocalSelection] = useState<React.Key[]>([]);
  const selectedRowKeys = providedSelection ?? restProps.rowSelection?.selectedRowKeys ?? localSelection;
  const [batchBusy, setBatchBusy] = useState<string | null>(null);
  const batchRunning = React.useRef(false);
  const viewState = React.useRef<TableViewState<T> | undefined>(undefined);
  const tableRoot = React.useRef<HTMLDivElement>(null);
  const rowKey = restProps.rowKey ?? 'key';
  const getRecordKey = React.useCallback(
    (record: T) =>
      typeof rowKey === 'function' ? rowKey(record) : (record[rowKey as keyof T] as React.Key | undefined),
    [rowKey],
  );
  const sourceRecords = useMemo(
    () =>
      new Map(
        immutableRows
          ? (restProps.dataSource ?? []).flatMap((record) => {
              const key = getRecordKey(record);
              return key == null ? [] : [[key, record] as const];
            })
          : [],
      ),
    [immutableRows, restProps.dataSource, getRecordKey],
  );
  const sourceRecordsRef = React.useRef(sourceRecords);
  sourceRecordsRef.current = sourceRecords;
  const resolveRecord = React.useCallback(
    (record: T): T => {
      const key = getRecordKey(record);
      const source = key == null ? undefined : sourceRecordsRef.current.get(key);
      return source && sameRecordValues(source, record) ? source : record;
    },
    [getRecordKey],
  );
  const sourceColumns = useMemo(
    () =>
      initialColumns.map((col, index) => {
        const cached = immutableRows && col.render ? cacheCellRendering<T>(col.render, resolveRecord) : undefined;
        return {
          ...col,
          align: 'center' as const,
          key: col.key || col.dataIndex?.toString() || `col-${index}`,
          render: cached?.render ?? col.render,
          shouldCellUpdate:
            col.shouldCellUpdate ??
            (col.dataIndex != null && !col.indexSensitive ? cached?.shouldCellUpdate : undefined),
        };
      }),
    [initialColumns, immutableRows, resolveRecord],
  );

  // Chỉ lưu tùy chọn bố cục; luôn lấy renderer/quyền hiện tại từ props.
  const [columnLayout, setColumnLayout] = useState<
    Array<{ key: React.Key; visible: boolean; width?: ColumnType<T>['width'] }>
  >(() =>
    sourceColumns.map((col) => ({
      key: col.key,
      visible: true,
    })),
  );
  const columnKeys = JSON.stringify(sourceColumns.map((col) => col.key));
  React.useEffect(() => {
    setColumnLayout((previous) => {
      const keys = new Set(sourceColumns.map((col) => col.key));
      const next = previous.filter((col) => keys.has(col.key));
      for (const column of sourceColumns) {
        if (!next.some((col) => col.key === column.key)) next.push({ key: column.key, visible: true });
      }
      return next.length === previous.length && next.every((col, index) => col === previous[index]) ? previous : next;
    });
  }, [columnKeys, sourceColumns]);

  const columnData = useMemo(() => {
    const definitions = new Map(sourceColumns.map((col) => [col.key, col]));
    const ordered = columnLayout.flatMap((layout) => {
      const definition = definitions.get(layout.key);
      if (!definition) return [];
      definitions.delete(layout.key);
      return [{ ...definition, ...layout, width: layout.width ?? (definition.width || 150) }];
    });
    return [
      ...ordered,
      ...[...definitions.values()].map((col) => ({ ...col, visible: true, width: col.width || 150 })),
    ];
  }, [columnLayout, sourceColumns]);

  const runBatch = async (key: string, action: (keys: React.Key[], rows: T[]) => unknown) => {
    if (batchRunning.current) return;
    const wanted = new Set(selectedRowKeys);
    const records = (restProps.dataSource ?? []).filter((row) => wanted.has(getRecordKey(row)!));
    if (!records.length) return;
    batchRunning.current = true;
    setBatchBusy(key);
    try {
      await action(
        records.map((row) => getRecordKey(row)!),
        records,
      );
    } catch (error) {
      message.error(error instanceof Error ? error.message : t('table_action_failed'));
    } finally {
      batchRunning.current = false;
      setBatchBusy(null);
    }
  };

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    }),
  );

  const handleResize = React.useCallback(
    (colKey: React.Key): NonNullable<SmartHeaderCellProps['onResize']> =>
      (_event, { size, widths }) => {
        setColumnLayout((previous) =>
          previous.map((column) => {
            const width = column.key === colKey ? columnWidth(size.width) : widths?.[String(column.key)];
            return width == null ? column : { ...column, width };
          }),
        );
      },
    [],
  );

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over) return;

    if (active.id !== over.id) {
      // Check if it's a column or row drag
      const activeCol = columnData.some((c) => c.key === active.id);
      if (activeCol) {
        // Column dragging
        setColumnLayout((prev) => {
          const activeIndex = prev.findIndex((i) => i.key === active.id);
          const overIndex = prev.findIndex((i) => i.key === over.id);
          return arrayMove(prev, activeIndex, overIndex);
        });
      } else if (rowDraggable && onRowDragEnd) {
        // Row dragging
        onRowDragEnd(active.id as string, over.id as string);
      }
    }
  };

  const getColumnSearchProps = React.useCallback(
    (column: SmartTableColumn<T>) => {
      const dataIndex = column.dataIndex;
      const title = toSearchableParts(column.title).join(' ');
      const searchCache = immutableRows ? new WeakMap<T, string>() : undefined;

      return {
        filterDropdown: renderColumnFilterDropdown.bind(null, title),
        filterIcon: columnFilterIcon,
        onFilter: (value: React.Key | boolean, record: T) => {
          const searchValue = String(value ?? '')
            .trim()
            .toLowerCase();
          if (!searchValue) return true;

          const source = resolveRecord(record);
          let text = searchCache?.get(source);
          if (text === undefined) {
            const recordValue = getRecordValue(record, dataIndex);
            const fieldValues = column.searchFields?.map((field) => getRecordValue(record, field)) ?? [];
            const customSearchValue = column.searchText?.(record);
            const renderedValue = column.searchText ? undefined : column.render?.(recordValue, record, 0);
            text = [
              ...toSearchableParts(recordValue),
              ...fieldValues.flatMap((fieldValue) => toSearchableParts(fieldValue)),
              ...toSearchableParts(customSearchValue),
              ...toSearchableParts(renderedValue),
            ]
              .join(' ')
              .toLowerCase();
            searchCache?.set(source, text);
          }
          return text.includes(searchValue);
        },
      };
    },
    [immutableRows, resolveRecord],
  );

  const handleAutoFit = React.useCallback(
    (column: SmartTableColumn<T>, key: React.Key) => {
      const root = tableRoot.current;
      if (!root) return;
      const rows = tableViewRows(restProps.dataSource ?? [], columnData, viewState.current);
      const values = rows.map((row, index) => {
        const value = getRecordValue(row, column.dataIndex);
        return column.render ? column.render(value, row, index) : value;
      });
      handleResize(key)(null, {
        size: { width: autoFitColumnWidth(root, String(key), column.title, values) },
        widths: measuredColumnWidths(root),
      });
    },
    [restProps.dataSource, columnData, handleResize],
  );

  const mergedColumns = useMemo(() => {
    return columnData
      .filter((col) => col.visible)
      .map((col) => {
        const newCol = { ...col };

        if (col.searchable && col.dataIndex) {
          Object.assign(newCol, getColumnSearchProps(col));
        }

        return {
          ...newCol,
          onCell: (record: T, rowIndex?: number) => ({
            ...col.onCell?.(record, rowIndex),
            'data-smart-column-key': String(col.key),
          }),
          onHeaderCell: (column: HeaderColumn<T>) => ({
            ...col.onHeaderCell?.(column),
            width: column.width,
            onResize: handleResize(column.key!),
            onAutoFit: handleAutoFit.bind(null, col, column.key!),
            id: String(column.key),
            resizable: column.resizable !== false,
          }),
        };
      });
  }, [columnData, handleAutoFit, handleResize, getColumnSearchProps]);

  const handleExport = (format: SmartTableExportFormat) =>
    runBatch('export', async (_keys, rows) => {
      const visible = columnData.filter(
        (column) =>
          column.visible &&
          column.hidden !== true &&
          column.exportable !== false &&
          (!column.responsive || column.responsive.some((breakpoint) => screens[breakpoint])) &&
          (column.dataIndex != null || column.exportValue),
      );
      const selected = new Map(rows.map((row) => [getRecordKey(row), row]));
      const currentView = tableViewRows(restProps.dataSource ?? [], mergedColumns, viewState.current);
      const indices = new Map(currentView.map((row, index) => [getRecordKey(row), index]));
      const ordered = currentView.flatMap((row) => {
        const current = selected.get(getRecordKey(row));
        return current ? [current] : [];
      });
      if (onBatchExport) {
        await onBatchExport(
          ordered.map((row) => getRecordKey(row)!),
          format,
          ordered,
          visible,
        );
        return;
      }
      if (!ordered.length || !visible.length) return;
      await downloadTableData(
        [
          visible.map((column) => tableText(column.title) || String(column.dataIndex ?? column.key)),
          ...ordered.map((row) =>
            visible.map((column) => {
              const index = indices.get(getRecordKey(row))!;
              if (column.exportValue) return column.exportValue(row, index);
              const value = getRecordValue(row, column.dataIndex);
              return tableText(column.render?.(value, row, index)) || tableText(value);
            }),
          ),
        ],
        `Table_${new Date().toISOString().replaceAll(':', '-')}`,
        format === 'excel' ? 'excel' : 'csv',
      );
    });

  const exportFormats: SmartTableExportFormat[] = onBatchExport ? batchExportFormats : ['excel', 'csv'];
  const exportMenuItems: MenuProps['items'] = [
    { key: 'csv', label: t('export_csv'), onClick: () => handleExport('csv') },
    { key: 'excel', label: t('export_excel'), onClick: () => handleExport('excel') },
    { key: 'pdf', label: t('export_pdf'), onClick: () => handleExport('pdf') },
  ].filter((item) => exportFormats.includes(item.key as SmartTableExportFormat));

  const batchToolbar = (
    <AnimatePresence>
      {selectedRowKeys.length > 0 && (
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -20 }}
          style={{ display: 'flex', alignItems: 'center', gap: 12 }}
        >
          <Space>
            <Badge count={selectedRowKeys.length} style={{ backgroundColor: '#1677ff' }} />
            <Typography.Text type="secondary" style={{ fontSize: 13 }}>
              {t('items_selected')}
            </Typography.Text>
          </Space>
          <Divider orientation="vertical" />
          {onBatchDelete && (
            <Button
              danger
              icon={<DeleteOutlined />}
              disabled={batchBusy !== null}
              loading={batchBusy === 'delete'}
              onClick={() => void runBatch('delete', onBatchDelete)}
            >
              {t('delete')}
            </Button>
          )}
          {allowBatchExport && exportFormats.length === 1 && (
            <Button
              icon={<DownloadOutlined />}
              disabled={batchBusy !== null}
              loading={batchBusy === 'export'}
              onClick={() => handleExport(exportFormats[0])}
            >
              {t('export')}
            </Button>
          )}
          {allowBatchExport && exportFormats.length > 1 && (
            <Dropdown menu={{ items: exportMenuItems }} disabled={batchBusy !== null}>
              <Button icon={<DownloadOutlined />} loading={batchBusy === 'export'}>
                {t('export')}
              </Button>
            </Dropdown>
          )}
          {batchActions.map((action) => (
            <Button
              key={action.key}
              icon={action.icon}
              danger={action.danger}
              disabled={action.disabled || batchBusy !== null}
              loading={batchBusy === action.key}
              onClick={() => void runBatch(action.key, action.onClick)}
            >
              {action.label}
            </Button>
          ))}
        </motion.div>
      )}
    </AnimatePresence>
  );

  const renderInheritedExpandedCell = (col: ColumnType<T>, record: T, index: number) => {
    const value = getRecordValue(record, col.dataIndex);
    const content = col.render ? (col.render(value, record, index) as React.ReactNode) : (value as React.ReactNode);

    return content === undefined || content === null || content === '' ? (
      <span className="text-slate-400 text-xs">N/A</span>
    ) : (
      content
    );
  };

  const inheritedExpandedRowRender = (record: T, index: number) => (
    <div className="smart-table-expanded-grid">
      {mergedColumns.map((col) => (
        <div className="smart-table-expanded-item" key={String(col.key || col.dataIndex || index)}>
          <div className="smart-table-expanded-label">{col.title as React.ReactNode}</div>
          <div className="smart-table-expanded-value">{renderInheritedExpandedCell(col, record, index)}</div>
        </div>
      ))}
    </div>
  );

  const tableExpandable = responsiveExpanded
    ? {
        columnWidth: 44,
        fixed: 'left' as const,
        rowExpandable: () => true,
        ...restProps.expandable,
        expandedRowRender: restProps.expandable?.expandedRowRender || inheritedExpandedRowRender,
      }
    : restProps.expandable;

  const isVirtual = Boolean(restProps.virtual);
  const effectiveSticky = useMemo(() => {
    if (isVirtual || restProps.scroll?.y != null || !restProps.sticky) return false;
    return { offsetHeader: 64, ...(typeof restProps.sticky === 'object' ? restProps.sticky : {}) };
  }, [isVirtual, restProps.sticky, restProps.scroll?.y]);
  const effectiveExpandable = tableExpandable;
  const visibleColumns = columnData.filter(
    (column) =>
      column.visible &&
      !column.hidden &&
      (!column.responsive || column.responsive.some((breakpoint) => screens[breakpoint])),
  );
  const hasSizedColumns = columnLayout.some((column) => typeof column.width === 'number');
  const { totalWidth, scroll: effectiveScroll } = tableDimensions(
    visibleColumns,
    restProps.scroll,
    restProps.rowSelection,
    Boolean(effectiveExpandable),
    hasSizedColumns,
  );

  const tableElement = restProps.components?.table ?? 'table';
  const tableElementContext = useMemo(
    () => ({ width: hasSizedColumns ? totalWidth : undefined, component: tableElement }),
    [hasSizedColumns, totalWidth, tableElement],
  );
  const tableComponents = useMemo(
    () => ({
      header: {
        cell: SmartHeaderCell,
      },
      ...restProps.components,
      table: SmartTableElement,
      body: !isVirtual && rowDraggable ? { row: SortableRow } : restProps.components?.body,
    }),
    [isVirtual, rowDraggable, restProps.components],
  );
  const effectivePagination = useMemo(() => {
    const pagination = restProps.pagination;
    if (pagination === false) return false;
    return {
      ...pagination,
      defaultPageSize: pagination?.defaultPageSize ?? 50,
      pageSizeOptions: pagination?.pageSizeOptions ?? ['10', '20', '50', '100'],
    };
  }, [restProps.pagination]);

  const columnSelector = (
    <Popover
      trigger="click"
      placement="bottomRight"
      zIndex={2100}
      getPopupContainer={() => document.body}
      title={<span className="font-semibold text-slate-800 text-sm">{t('show_columns')}</span>}
      content={
        <div className="p-1 min-w-[180px] max-h-80 overflow-y-auto max-w-[calc(100vw-32px)]">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {columnData.map((col, i) => (
              <Checkbox
                key={col.key || i}
                checked={col.visible}
                onChange={(e) => {
                  setColumnLayout((previous) =>
                    previous.map((layout) =>
                      layout.key === col.key ? { ...layout, visible: e.target.checked } : layout,
                    ),
                  );
                }}
              >
                {col.title as string}
              </Checkbox>
            ))}
          </div>
        </div>
      }
    >
      <Button data-tour={PAGE_TOUR_TARGETS.columns} icon={<SettingOutlined />}>
        {t('columns')}
      </Button>
    </Popover>
  );

  return (
    <div
      ref={tableRoot}
      className="smart-table w-full max-w-full overflow-visible"
    >
      <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center' }}>{batchToolbar}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {extraActions}
          {columnSelector}
        </div>
      </div>
      <TableElementContext.Provider value={tableElementContext}>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={onDragEnd}
        modifiers={rowDraggable ? [restrictToVerticalAxis] : []}
      >
        <SortableContext
          items={columnData.filter((c) => c.visible).map((c) => c.key as string)}
          strategy={horizontalListSortingStrategy}
        >
          <Table
            {...restProps}
            pagination={effectivePagination}
            tableLayout={restProps.tableLayout ?? 'fixed'}
            scroll={effectiveScroll}
            rowSelection={
              restProps.rowSelection
                ? {
                    ...restProps.rowSelection,
                    columnWidth: restProps.rowSelection.columnWidth ?? 48,
                    selectedRowKeys,
                    onChange: (keys, rows, info) => {
                      if (providedSelection == null && restProps.rowSelection?.selectedRowKeys == null)
                        setLocalSelection(keys);
                      restProps.rowSelection?.onChange?.(keys, rows, info);
                    },
                  }
                : undefined
            }
            onChange={(pagination, filters, sorter, extra) => {
              viewState.current = { filters, sorter };
              restProps.onChange?.(pagination, filters, sorter, extra);
            }}
            sticky={effectiveSticky}
            expandable={effectiveExpandable}
            bordered
            locale={{
              ...restProps.locale,
              emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('no_data')} />,
            }}
            components={tableComponents}
            onRow={
              !isVirtual && rowDraggable
                ? (
                    record: T,
                  ): React.HTMLAttributes<HTMLTableRowElement> & { 'data-row-key': React.Key | undefined } => ({
                    'data-row-key': record.key,
                  })
                : restProps.onRow
            }
            columns={mergedColumns}
          />
        </SortableContext>
      </DndContext>
      </TableElementContext.Provider>
    </div>
  );
}

export const SmartTable = React.memo(SmartTableView) as typeof SmartTableView;
