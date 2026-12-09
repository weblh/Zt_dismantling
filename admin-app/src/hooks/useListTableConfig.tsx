import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ColumnsType, ColumnType } from 'antd/es/table';
import ResizableTitle from '@/components/ResizableTitle';
import HeaderColumnMenu, {
  type HeaderSortOrder,
} from '@/components/HeaderColumnMenu';
import ColumnVisibilityPanel from '@/components/ColumnVisibilityPanel';
import {
  buildUniqueFieldOptions,
  type FuzzySelectOption,
} from '@/components/BasicFuzzyFilter';
import {
  DEFAULT_FIELD_FILTER_OP,
  type FieldFilterOp,
} from '@/utils/fieldFilterOps';
import {
  getPageListConfig,
  resetPageColumnConfig,
  setPageListConfig,
  type PageListKey,
} from '@/utils/listUiConfig';

/** 列表滚动容器：优先主内容区，保证 sticky 横向条随可视高度贴底 */
function resolveListScrollContainer(): HTMLElement {
  const content = document.querySelector('.app-content') as HTMLElement | null;
  if (content) return content;
  return document.documentElement;
}

/**
 * 列表宽表：表头吸顶 + 横向滚动条贴在可视区域底部（相对 .app-content），
 * 随窗口/内容区高度变化自动重算位置，避免必须滚到表格最底才能拖横向条。
 * 收车 / 议价共用同一套布局，两套前端行为一致。
 */
export const LIST_TABLE_STICKY = {
  offsetHeader: 0,
  offsetScroll: 0,
  getContainer: resolveListScrollContainer,
};

export function getColumnKey<T>(col: ColumnType<T>): string {
  if (col.key != null && col.key !== '') return String(col.key);
  const di = col.dataIndex;
  if (Array.isArray(di)) return di.join('.');
  if (di != null && di !== '') return String(di);
  return '';
}

function applyOrder<T>(columns: ColumnsType<T>, order?: string[]): ColumnsType<T> {
  if (!order?.length) return columns;
  const map = new Map<string, ColumnType<T>>();
  columns.forEach((col) => {
    const key = getColumnKey(col);
    if (key) map.set(key, col);
  });

  const left: ColumnType<T>[] = [];
  const middle: ColumnType<T>[] = [];
  const right: ColumnType<T>[] = [];
  columns.forEach((col) => {
    if (col.fixed === 'left' || col.fixed === true) left.push(col);
    else if (col.fixed === 'right') right.push(col);
    else middle.push(col);
  });

  const orderedMiddle: ColumnType<T>[] = [];
  const used = new Set<string>();
  order.forEach((key) => {
    const col = map.get(key);
    if (!col || col.fixed === 'left' || col.fixed === true || col.fixed === 'right') return;
    orderedMiddle.push(col);
    used.add(key);
  });
  middle.forEach((col) => {
    const key = getColumnKey(col);
    if (!used.has(key)) orderedMiddle.push(col);
  });

  return [...left, ...orderedMiddle, ...right];
}

function applyWidths<T>(
  columns: ColumnsType<T>,
  widths?: Record<string, number>,
): ColumnsType<T> {
  if (!widths || !Object.keys(widths).length) return columns;
  return columns.map((col) => {
    const key = getColumnKey(col);
    const w = key ? widths[key] : undefined;
    if (w == null || w <= 0) return col;
    return { ...col, width: w };
  });
}

function sumScrollX<T>(columns: ColumnsType<T>, fallback: number): number {
  let sum = 0;
  let hasWidth = false;
  columns.forEach((col) => {
    const w = typeof col.width === 'number' ? col.width : Number(col.width);
    if (Number.isFinite(w) && w > 0) {
      sum += w;
      hasWidth = true;
    }
  });
  // 选择列约 48px + 预留滚动条占位，避免表头/内容列宽对不齐出现空白缝
  return hasWidth ? sum + 48 + 8 : fallback;
}

function resolveTitleNode(title: ColumnType<unknown>['title']): ReactNode {
  if (typeof title === 'function') {
    // 仅取展示文案；表头菜单不依赖 sort/filter 回调参数
    return (title as (props: Record<string, unknown>) => ReactNode)({});
  }
  return title ?? null;
}

function compareValues(a: unknown, b: unknown): number {
  if (a == null && b == null) return 0;
  if (a == null) return -1;
  if (b == null) return 1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  const as = String(a).trim();
  const bs = String(b).trim();
  if (!as && !bs) return 0;
  if (!as) return -1;
  if (!bs) return 1;
  // 中文按拼音首字母 A-Z（供应商等）；numeric 兼顾编号/数字串
  return as.localeCompare(bs, 'zh-CN', { numeric: true, sensitivity: 'base' });
}

export type FieldValuesChange =
  | Record<string, string>
  | ((prev: Record<string, string>) => Record<string, string>);
export type FieldOpsChange =
  | Record<string, FieldFilterOp>
  | ((prev: Record<string, FieldFilterOp>) => Record<string, FieldFilterOp>);

export interface HeaderMenuFilterState {
  fieldValues: Record<string, string>;
  /** 支持函数式更新，表头多列筛选连续确定时不丢其它列 */
  onFieldValuesChange: (values: FieldValuesChange) => void;
  selectedFields: string[];
  onSelectedFieldsChange: (fields: string[]) => void;
  fieldOps?: Record<string, FieldFilterOp>;
  onFieldOpsChange?: (ops: FieldOpsChange) => void;
  /** 当前列表数据，用于生成筛选建议 */
  optionSource?: object[];
  valueLabels?: Record<string, Record<string, string>>;
  /** 静态枚举选项 */
  fieldOptions?: Record<string, FuzzySelectOption[]>;
  /** 不展示列菜单的 key（如操作列） */
  excludeKeys?: string[];
}

export interface UseListTableConfigOptions<T> {
  pageKey: PageListKey;
  defaultColumns: ColumnsType<T>;
  /** scroll.x 下限，默认 800 */
  minScrollX?: number;
  /** 是否允许拖拽改列序，默认 false（业务需要一屏看全字段，避免误拖乱序） */
  enableReorder?: boolean;
  /**
   * 是否启用简道云风格表头菜单（排序/冻结/隐藏/分组），默认 true。
   * 传入 headerMenu 时额外启用条件筛选。
   */
  enableHeaderMenu?: boolean;
  /** 不展示列菜单 / 显示字段的 key，默认 action */
  excludeHeaderMenuKeys?: string[];
  /** 表头条件筛选与工具栏筛选联动（可选） */
  headerMenu?: HeaderMenuFilterState;
  /** 进入页面时的默认表头排序（如过磅日期降序；可多列） */
  defaultSort?:
    | { key: string; order: NonNullable<HeaderSortOrder> }
    | { key: string; order: NonNullable<HeaderSortOrder> }[];
  /** 表头排序变化时回调（多列同时升/降序，用于改走后端全量排序） */
  onSortChange?: (
    sorts: { key: string; order: NonNullable<HeaderSortOrder> }[],
  ) => void;
  /** 始终展示的列（忽略本地「隐藏列」配置，如流程状态） */
  alwaysVisibleKeys?: string[];
}

type ColumnSortItem = { key: string; order: NonNullable<HeaderSortOrder> };

function normalizeSortList(
  sort?: ColumnSortItem | ColumnSortItem[] | null,
): ColumnSortItem[] {
  if (!sort) return [];
  return Array.isArray(sort) ? [...sort] : [sort];
}

export function useListTableConfig<T extends object>(options: UseListTableConfigOptions<T>) {
  const {
    pageKey,
    defaultColumns,
    minScrollX = 800,
    enableReorder = false,
    enableHeaderMenu = true,
    excludeHeaderMenuKeys,
    headerMenu,
    defaultSort,
    onSortChange,
    alwaysVisibleKeys,
  } = options;
  const excludeKeys = useMemo(
    () => new Set(excludeHeaderMenuKeys || headerMenu?.excludeKeys || ['action', '操作']),
    [excludeHeaderMenuKeys, headerMenu?.excludeKeys],
  );
  const alwaysVisible = useMemo(
    () => new Set(alwaysVisibleKeys || []),
    [alwaysVisibleKeys],
  );

  const initial = useMemo(() => getPageListConfig(pageKey), [pageKey]);
  const [columnWidths, setColumnWidths] = useState<Record<string, number>>(
    () => ({ ...(initial.columnWidths || {}) }),
  );
  const [columnOrder, setColumnOrder] = useState<string[] | undefined>(
    () => (initial.columnOrder?.length ? [...initial.columnOrder] : undefined),
  );
  const [hiddenColumns, setHiddenColumns] = useState<string[]>(
    () => (initial.hiddenColumns || []).filter((k) => !alwaysVisible.has(k)),
  );
  const [frozenColumns, setFrozenColumns] = useState<string[]>(
    () => [...(initial.frozenColumns || [])],
  );
  const [sortState, setSortState] = useState<ColumnSortItem[]>(() =>
    normalizeSortList(defaultSort),
  );
  const [groupByKey, setGroupByKey] = useState<string | null>(null);
  const dragKeyRef = useRef<string | null>(null);

  const persistAll = useCallback(
    (patch: {
      columnWidths?: Record<string, number>;
      columnOrder?: string[];
      hiddenColumns?: string[];
      frozenColumns?: string[];
    }) => {
      setPageListConfig(pageKey, {
        columnWidths: patch.columnWidths,
        columnOrder: patch.columnOrder,
        hiddenColumns: patch.hiddenColumns,
        frozenColumns: patch.frozenColumns,
      });
    },
    [pageKey],
  );

  const persist = useCallback(
    (nextWidths: Record<string, number>, nextOrder?: string[]) => {
      persistAll({
        columnWidths: nextWidths,
        columnOrder: nextOrder,
        hiddenColumns,
        frozenColumns,
      });
    },
    [persistAll, hiddenColumns, frozenColumns],
  );

  const handleResize = useCallback((key: string, width: number) => {
    setColumnWidths((prev) => ({ ...prev, [key]: width }));
  }, []);

  const handleResizeStop = useCallback(
    (key: string, width: number) => {
      setColumnWidths((prev) => {
        const next = { ...prev, [key]: width };
        persist(next, columnOrder);
        return next;
      });
    },
    [columnOrder, persist],
  );

  const handleReorderDrop = useCallback(
    (targetKey: string) => {
      const fromKey = dragKeyRef.current;
      dragKeyRef.current = null;
      if (!fromKey || fromKey === targetKey) return;

      setColumnOrder((prevOrder) => {
        const baseKeys = (prevOrder?.length
          ? prevOrder
          : defaultColumns
              .filter((c) => c.fixed !== 'left' && c.fixed !== true && c.fixed !== 'right')
              .map((c) => getColumnKey(c))
              .filter(Boolean));

        const keys = [...baseKeys];
        const fromIdx = keys.indexOf(fromKey);
        const toIdx = keys.indexOf(targetKey);
        if (fromIdx < 0 || toIdx < 0) return prevOrder;

        keys.splice(fromIdx, 1);
        keys.splice(toIdx, 0, fromKey);

        setColumnWidths((widths) => {
          persist(widths, keys);
          return widths;
        });
        return keys;
      });
    },
    [defaultColumns, persist],
  );

  const applyColumnFilter = useCallback(
    (key: string, op: FieldFilterOp, value: string) => {
      if (!headerMenu) return;
      const { onFieldValuesChange, onFieldOpsChange } = headerMenu;
      // 只写表头筛选状态，不写入工具栏勾选/输入框，便于多列并行模糊搜
      onFieldValuesChange((prev) => ({ ...prev, [key]: value }));
      onFieldOpsChange?.((prev) => ({ ...prev, [key]: op }));
    },
    [headerMenu],
  );

  const clearColumnFilter = useCallback(
    (key: string) => {
      if (!headerMenu) return;
      const { onFieldValuesChange, onFieldOpsChange } = headerMenu;
      onFieldValuesChange((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      onFieldOpsChange?.((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    },
    [headerMenu],
  );

  const toggleFreeze = useCallback(
    (key: string) => {
      setFrozenColumns((prev) => {
        const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
        persistAll({
          columnWidths,
          columnOrder,
          hiddenColumns,
          frozenColumns: next,
        });
        return next;
      });
    },
    [persistAll, columnWidths, columnOrder, hiddenColumns],
  );

  const showColumn = useCallback(
    (key: string) => {
      setHiddenColumns((prev) => {
        const next = prev.filter((k) => k !== key);
        persistAll({
          columnWidths,
          columnOrder,
          hiddenColumns: next,
          frozenColumns,
        });
        return next;
      });
    },
    [persistAll, columnWidths, columnOrder, frozenColumns],
  );

  const hideColumn = useCallback(
    (key: string) => {
      if (alwaysVisible.has(key)) return;
      setHiddenColumns((prev) => {
        if (prev.includes(key)) return prev;
        const next = [...prev, key];
        persistAll({
          columnWidths,
          columnOrder,
          hiddenColumns: next,
          frozenColumns,
        });
        return next;
      });
    },
    [alwaysVisible, persistAll, columnWidths, columnOrder, frozenColumns],
  );

  const setHiddenColumnsPersist = useCallback(
    (next: string[]) => {
      const filtered = next.filter((k) => !alwaysVisible.has(k));
      setHiddenColumns(filtered);
      persistAll({
        columnWidths,
        columnOrder,
        hiddenColumns: filtered,
        frozenColumns,
      });
    },
    [alwaysVisible, persistAll, columnWidths, columnOrder, frozenColumns],
  );

  /** 供「显示字段」面板：操作列可隐藏，其余仍按 excludeKeys 排除 */
  const columnVisibilityFields = useMemo(() => {
    return defaultColumns
      .map((col) => {
        const key = getColumnKey(col);
        if (!key) return null;
        const isActionCol = key === 'action' || key === '操作';
        // 操作列允许在「配置列设置」中勾选隐藏；其它 excludeKeys 仍不进面板
        if (!isActionCol && excludeKeys.has(key)) return null;
        const label = resolveTitleNode(col.title as ColumnType<unknown>['title']);
        const labelText =
          typeof label === 'string' || typeof label === 'number'
            ? String(label)
            : isActionCol
              ? '操作'
              : key;
        return { key, label: labelText };
      })
      .filter(Boolean) as { key: string; label: string }[];
  }, [defaultColumns, excludeKeys]);

  const columns = useMemo(() => {
    const withWidth = applyWidths(defaultColumns, columnWidths);
    const withFreeze = withWidth.map((col) => {
      const key = getColumnKey(col);
      if (!key || !frozenColumns.includes(key)) return col;
      if (col.fixed === 'right') return col;
      return { ...col, fixed: 'left' as const };
    });
    const ordered = applyOrder(withFreeze, columnOrder);
    const visible = ordered.filter((col) => {
      const key = getColumnKey(col);
      if (!key) return true;
      if (alwaysVisible.has(key)) return true;
      return !hiddenColumns.includes(key);
    });

    return visible.map((col) => {
      const key = getColumnKey(col);
      const originallyFixed =
        defaultColumns.some((c) => {
          const ck = getColumnKey(c);
          return ck === key && (c.fixed === 'left' || c.fixed === true || c.fixed === 'right');
        });
      const isFixed = col.fixed === 'left' || col.fixed === true || col.fixed === 'right';
      const reorderable = enableReorder && !isFixed && Boolean(key);
      const width = typeof col.width === 'number' ? col.width : Number(col.width) || undefined;

      const showMenu =
        enableHeaderMenu && Boolean(key) && !excludeKeys.has(key) && col.fixed !== 'right';

      let title = col.title;
      if (showMenu && key) {
        const filterEnabled = Boolean(headerMenu);
        const filterVal = headerMenu?.fieldValues[key] || '';
        const filterOp = headerMenu?.fieldOps?.[key] || DEFAULT_FIELD_FILTER_OP;
        // 表头筛选独立于工具栏勾选：有条件即高亮漏斗
        const filtered =
          !!headerMenu &&
          (filterOp === 'empty' ||
            filterOp === 'notEmpty' ||
            filterVal.trim().length > 0);

        const staticOpts = headerMenu?.fieldOptions?.[key];
        const autoOpts =
          filterEnabled &&
          !staticOpts?.length &&
          headerMenu?.optionSource?.length
            ? buildUniqueFieldOptions(
                headerMenu.optionSource,
                key,
                headerMenu.valueLabels?.[key],
              )
            : null;
        const options = staticOpts || autoOpts || undefined;
        // 静态枚举（如结账情况）用下拉点选，展示中文文案
        const filterSelectMode = staticOpts?.length ? 'select' : 'autocomplete';

        const rawTitle = resolveTitleNode(col.title as ColumnType<unknown>['title']);
        const sortIdx = sortState.findIndex((s) => s.key === key);
        const activeSort = sortIdx >= 0 ? sortState[sortIdx] : null;
        title = (
          <HeaderColumnMenu
            columnKey={key}
            title={rawTitle}
            filtered={filtered}
            filterValue={filterVal}
            filterOp={filterOp}
            options={options || undefined}
            filterSelectMode={filterSelectMode}
            enableFilter={filterEnabled}
            sortOrder={activeSort?.order ?? null}
            sortIndex={sortIdx >= 0 ? sortIdx + 1 : null}
            frozen={frozenColumns.includes(key) || originallyFixed}
            grouped={groupByKey === key}
            onSort={(order) => {
              setSortState((prev) => {
                const without = prev.filter((s) => s.key !== key);
                const next = order ? [...without, { key, order }] : without;
                onSortChange?.(next);
                return next;
              });
            }}
            onToggleFreeze={
              originallyFixed && col.fixed === 'right'
                ? undefined
                : originallyFixed
                  ? undefined
                  : () => toggleFreeze(key)
            }
            onHide={() => hideColumn(key)}
            onToggleGroup={() =>
              setGroupByKey((prev) => {
                const next = prev === key ? null : key;
                if (next) {
                  setSortState((prevSorts) => {
                    const without = prevSorts.filter((s) => s.key !== next);
                    const sorts = [...without, { key: next, order: 'ascend' as const }];
                    onSortChange?.(sorts);
                    return sorts;
                  });
                }
                return next;
              })
            }
            onApplyFilter={
              filterEnabled
                ? ({ op, value }) => applyColumnFilter(key, op, value)
                : undefined
            }
            onClearFilter={filterEnabled ? () => clearColumnFilter(key) : undefined}
          />
        );
      }

      return {
        ...col,
        key: key || col.key,
        title,
        onHeaderCell: (): Record<string, unknown> => ({
          width,
          columnKey: key,
          reorderable,
          onResize: key ? (w: number) => handleResize(key, w) : undefined,
          onResizeStop: key ? (w: number) => handleResizeStop(key, w) : undefined,
          onColumnDragStart: (k: string) => {
            dragKeyRef.current = k;
          },
          onColumnDrop: handleReorderDrop,
        }),
      };
    }) as ColumnsType<T>;
  }, [
    alwaysVisible,
    applyColumnFilter,
    clearColumnFilter,
    columnOrder,
    columnWidths,
    defaultColumns,
    enableHeaderMenu,
    enableReorder,
    excludeKeys,
    frozenColumns,
    groupByKey,
    handleReorderDrop,
    handleResize,
    handleResizeStop,
    headerMenu,
    hiddenColumns,
    hideColumn,
    onSortChange,
    sortState,
    toggleFreeze,
  ]);

  const scrollX = useMemo(() => sumScrollX(columns, minScrollX), [columns, minScrollX]);

  const resetColumnSettings = useCallback(() => {
    resetPageColumnConfig(pageKey);
    setColumnWidths({});
    setColumnOrder(undefined);
    setHiddenColumns([]);
    setFrozenColumns([]);
    const nextSort = normalizeSortList(defaultSort);
    setSortState(nextSort);
    onSortChange?.(nextSort);
    setGroupByKey(null);
  }, [pageKey, defaultSort, onSortChange]);

  /** 对当前页数据应用表头排序 / 分组排序（支持多列） */
  const applyHeaderSort = useCallback(
    (rows: T[]): T[] => {
      const sorts: ColumnSortItem[] = groupByKey
        ? [{ key: groupByKey, order: 'ascend' }]
        : sortState;
      if (!sorts.length) return rows;
      return [...rows].sort((ra, rb) => {
        for (const { key, order } of sorts) {
          const a = (ra as Record<string, unknown>)[key];
          const b = (rb as Record<string, unknown>)[key];
          const cmp = compareValues(a, b);
          if (cmp !== 0) return order === 'descend' ? -cmp : cmp;
        }
        return 0;
      });
    },
    [groupByKey, sortState],
  );

  const components = useMemo(
    () => ({
      header: {
        cell: ResizableTitle,
      },
    }),
    [],
  );

  const columnVisibilityButton = useMemo(
    () => (
      <ColumnVisibilityPanel
        fields={columnVisibilityFields}
        hiddenKeys={hiddenColumns}
        onHiddenKeysChange={setHiddenColumnsPersist}
      />
    ),
    [columnVisibilityFields, hiddenColumns, setHiddenColumnsPersist],
  );

  return {
    columns,
    components,
    scrollX,
    sticky: LIST_TABLE_STICKY,
    columnWidths,
    columnOrder,
    hiddenColumns,
    frozenColumns,
    groupByKey,
    sortState,
    resetColumnSettings,
    showColumn,
    hideColumn,
    setHiddenColumns: setHiddenColumnsPersist,
    columnVisibilityFields,
    columnVisibilityButton,
    applyHeaderSort,
  };
}
