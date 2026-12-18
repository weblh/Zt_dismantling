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
 * 用于「导出当前筛选全部」。
 * @param expectedTotal 列表页展示的合计条数；有值时优先按该目标拉满，避免 total 异常导致只导一页
 */
export async function fetchAllFilteredBizRows<T = Record<string, unknown>>(
  bizKey: string,
  query?: BizListQuery & { expectedTotal?: number },
  mapRow?: (row: Record<string, unknown>) => T,
): Promise<T[]> {
  const all: T[] = [];
  const seen = new Set<string>();
  let pageNo = 1;
  const hint = Number(query?.expectedTotal);
  let total =
    Number.isFinite(hint) && hint > 0 ? hint : Number.POSITIVE_INFINITY;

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
    const reported = Number(res.data?.total);
    // 接口 total 与列表合计取较大值，避免被截断成「只够一页」
    if (Number.isFinite(reported) && reported > 0) {
      total = Math.max(total === Number.POSITIVE_INFINITY ? 0 : total, reported);
    } else if (!(Number.isFinite(hint) && hint > 0) && records.length < PAGE_SIZE) {
      total = all.length + records.length;
    }

    if (!records.length) break;

    let added = 0;
    for (const row of records) {
      const key = String(row.dataId ?? row.id ?? '');
      if (key && seen.has(key)) continue;
      if (key) seen.add(key);
      all.push(mapRow ? mapRow(row) : (row as unknown as T));
      added += 1;
    }

    if (all.length >= total) break;
    // 本页不足一页，或本页全部是重复（合并本地行导致）则停止，避免死循环
    if (records.length < PAGE_SIZE || added === 0) break;
    pageNo += 1;
  }

  return all;
}
