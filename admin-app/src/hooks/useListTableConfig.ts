import { useCallback, useMemo, useRef, useState } from 'react';
import type { ColumnsType, ColumnType } from 'antd/es/table';
import ResizableTitle from '@/components/ResizableTitle';
import {
  getPageListConfig,
  resetPageColumnConfig,
  setPageListConfig,
  type PageListKey,
} from '@/utils/listUiConfig';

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

export interface UseListTableConfigOptions<T> {
  pageKey: PageListKey;
  defaultColumns: ColumnsType<T>;
  /** scroll.x 下限，默认 800 */
  minScrollX?: number;
  /** 是否允许拖拽改列序，默认 true */
  enableReorder?: boolean;
}

export function useListTableConfig<T extends object>(options: UseListTableConfigOptions<T>) {
  const { pageKey, defaultColumns, minScrollX = 800, enableReorder = true } = options;

  const initial = useMemo(() => getPageListConfig(pageKey), [pageKey]);
  const [columnWidths, setColumnWidths] = useState<Record<string, number>>(
    () => ({ ...(initial.columnWidths || {}) }),
  );
  const [columnOrder, setColumnOrder] = useState<string[] | undefined>(
    () => (initial.columnOrder?.length ? [...initial.columnOrder] : undefined),
  );
  const dragKeyRef = useRef<string | null>(null);

  const persist = useCallback(
    (nextWidths: Record<string, number>, nextOrder?: string[]) => {
      const patch: Parameters<typeof setPageListConfig>[1] = {
        columnWidths: nextWidths,
      };
      if (nextOrder?.length) patch.columnOrder = nextOrder;
      setPageListConfig(pageKey, patch);
    },
    [pageKey],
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

  const columns = useMemo(() => {
    const withWidth = applyWidths(defaultColumns, columnWidths);
    const ordered = applyOrder(withWidth, columnOrder);

    return ordered.map((col) => {
      const key = getColumnKey(col);
      const isFixed = col.fixed === 'left' || col.fixed === true || col.fixed === 'right';
      const reorderable = enableReorder && !isFixed && Boolean(key);
      const width = typeof col.width === 'number' ? col.width : Number(col.width) || undefined;

      return {
        ...col,
        key: key || col.key,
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
    columnOrder,
    columnWidths,
    defaultColumns,
    enableReorder,
    handleReorderDrop,
    handleResize,
    handleResizeStop,
  ]);

  const scrollX = useMemo(() => sumScrollX(columns, minScrollX), [columns, minScrollX]);

  const resetColumnSettings = useCallback(() => {
    resetPageColumnConfig(pageKey);
    setColumnWidths({});
    setColumnOrder(undefined);
  }, [pageKey]);

  const components = useMemo(
    () => ({
      header: {
        cell: ResizableTitle,
      },
    }),
    [],
  );

  return {
    columns,
    components,
    scrollX,
    columnWidths,
    columnOrder,
    resetColumnSettings,
  };
}
