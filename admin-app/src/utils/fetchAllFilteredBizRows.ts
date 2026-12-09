import { getJdyBusinessData } from '@/api/jdy';

/** 与后端 list*FromDb / listBizQueried 的 pageSize 上限一致 */
const PAGE_SIZE = 100;
/** 安全上限：最多约 5 万行，避免异常死循环 */
const MAX_PAGES = 500;

export type BizListQuery = {
  keyword?: string;
  sortField?: string;
  sortOrder?: 'ascend' | 'descend';
  sorts?: string;
  filters?: string;
};

/**
 * 按当前筛选/排序分页拉取业务列表全部行（后端每页最多 100）。
 * 用于「未勾选时导出当前筛选全部」。
 */
export async function fetchAllFilteredBizRows<T = Record<string, unknown>>(
  bizKey: string,
  query?: BizListQuery,
  mapRow?: (row: Record<string, unknown>) => T,
): Promise<T[]> {
  const all: T[] = [];
  let pageNo = 1;
  let total = Number.POSITIVE_INFINITY;

  while (pageNo <= MAX_PAGES && all.length < total) {
    const res = await getJdyBusinessData(bizKey, {
      pageNo,
      pageSize: PAGE_SIZE,
      keyword: query?.keyword || undefined,
      sortField: query?.sortField,
      sortOrder: query?.sortOrder,
      sorts: query?.sorts,
      filters: query?.filters,
    });
    const records = (res.data?.records || []) as Record<string, unknown>[];
    total = Number(res.data?.total ?? 0);
    if (!records.length) break;
    for (const row of records) {
      all.push(mapRow ? mapRow(row) : (row as unknown as T));
    }
    if (records.length < PAGE_SIZE) break;
    pageNo += 1;
  }

  return all;
}
