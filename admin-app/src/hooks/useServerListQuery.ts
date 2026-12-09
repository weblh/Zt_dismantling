import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildActiveFieldFilters, type FieldFilterOp } from '@/utils/fieldFilterOps';
import type { HeaderSortOrder } from '@/components/HeaderColumnMenu';

export type ServerSortItem = {
  key: string;
  order: NonNullable<HeaderSortOrder>;
};

/** 多列排序列表；空数组表示无排序。兼容旧单列写法时取 [0]。 */
export type ServerSortState = ServerSortItem[];

export type UseServerListQueryOptions = {
  /** 默认排序（可多列），如过磅日期降序 */
  defaultSort?: ServerSortItem | ServerSortItem[];
  selectedFields: string[];
  fieldValues: Record<string, string>;
  fieldOps: Record<string, FieldFilterOp>;
  /** 筛选变化时回到第 1 页 */
  onFiltersChangeResetPage?: () => void;
};

function normalizeDefaultSort(
  defaultSort?: ServerSortItem | ServerSortItem[],
): ServerSortState {
  if (!defaultSort) return [];
  return Array.isArray(defaultSort) ? [...defaultSort] : [defaultSort];
}

/**
 * 列表表头排序 + 分字段筛选 → 传给后端全量查询的参数。
 * 与 useListTableConfig 的 onSortChange / headerMenu 状态配合使用。
 * 支持多列同时升/降序，与模糊搜索、分字段筛选可叠加。
 */
export function useServerListQuery(options: UseServerListQueryOptions) {
  const {
    defaultSort,
    selectedFields,
    fieldValues,
    fieldOps,
    onFiltersChangeResetPage,
  } = options;

  const [headerSorts, setHeaderSorts] = useState<ServerSortState>(() =>
    normalizeDefaultSort(defaultSort),
  );

  const filtersParam = useMemo(() => {
    const active = buildActiveFieldFilters(selectedFields, fieldValues, fieldOps);
    return active.length ? JSON.stringify(active) : undefined;
  }, [selectedFields, fieldValues, fieldOps]);

  const filtersParamRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (filtersParamRef.current === undefined) {
      filtersParamRef.current = filtersParam;
      return;
    }
    if (filtersParamRef.current === filtersParam) return;
    filtersParamRef.current = filtersParam;
    onFiltersChangeResetPage?.();
  }, [filtersParam, onFiltersChangeResetPage]);

  const onSortChange = useCallback(
    (sorts: ServerSortState) => {
      setHeaderSorts(sorts);
      onFiltersChangeResetPage?.();
    },
    [onFiltersChangeResetPage],
  );

  const listQuery = useMemo(() => {
    const primary = headerSorts[0];
    return {
      /** 兼容旧后端：首列排序 */
      sortField: primary?.key,
      sortOrder: primary?.order,
      /** 多列排序 JSON：[{ field, order }] */
      sorts: headerSorts.length
        ? JSON.stringify(headerSorts.map((s) => ({ field: s.key, order: s.order })))
        : undefined,
      filters: filtersParam,
    };
  }, [headerSorts, filtersParam]);

  return {
    headerSorts,
    setHeaderSorts,
    /** @deprecated 兼容旧命名，等同 headerSorts[0] ?? null */
    headerSort: headerSorts[0] ?? null,
    setHeaderSort: (sort: ServerSortItem | null) => {
      setHeaderSorts(sort ? [sort] : []);
    },
    onSortChange,
    filtersParam,
    listQuery,
  };
}
