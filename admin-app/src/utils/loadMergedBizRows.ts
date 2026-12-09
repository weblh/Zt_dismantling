import { getLocalBusinessData } from '@/api/jdy';
import { getLocalBizRows, hydrateLocalBizRowsFromServer } from '@/utils/localBizStore';

export type LoadMergedBizRowsOptions = {
  /** 镜像分页上限，默认 5 页 */
  maxPages?: number;
  /** 每页条数，默认 100（后端上限） */
  pageSize?: number;
  keyword?: string;
  /**
   * 跳过服务端 biz_local 全量 hydrate（含大量照片时很慢）。
   * 列表接口本身会 mergeAppLocalRows，选号场景可开此选项加速。
   * 仍会合并本机 localStorage 缓存作兜底。
   */
  skipHydrate?: boolean;
};

function rowMergeKey(row: Record<string, unknown>): string {
  if (row.id != null && String(row.id).trim() !== '') return `id:${row.id}`;
  if (row.dataId != null && String(row.dataId).trim() !== '') return `dataId:${row.dataId}`;
  const code = String(row.code || row.entryCode || '').trim();
  if (code) return `code:${code}`;
  return '';
}

/**
 * 跨账号可见的业务行：只读本库（镜像表 + biz_local），不实时打简道云。
 * 先 hydrate biz_local，再分页拉本库列表；失败时仍保留已 hydrate / 本机数据。
 */
export async function loadMergedBizRows(
  bizKey: string,
  options?: LoadMergedBizRowsOptions,
): Promise<Record<string, unknown>[]> {
  const maxPages = Math.max(1, options?.maxPages ?? 5);
  const pageSize = Math.min(Math.max(options?.pageSize ?? 100, 1), 100);
  const map = new Map<string, Record<string, unknown>>();
  const push = (row: Record<string, unknown>) => {
    const key = rowMergeKey(row);
    if (!key) return;
    const prev = map.get(key);
    map.set(key, prev ? { ...prev, ...row } : row);
  };

  if (!options?.skipHydrate) {
    await hydrateLocalBizRowsFromServer<{ id?: number | string }>(bizKey);
  }
  getLocalBizRows<Record<string, unknown>>(bizKey).forEach(push);

  try {
    for (let page = 1; page <= maxPages; page += 1) {
      const res = await getLocalBusinessData(bizKey, {
        pageNo: page,
        pageSize,
        keyword: options?.keyword || undefined,
      });
      const records = (res.data?.records || []) as Record<string, unknown>[];
      if (!records.length) break;
      records.forEach(push);
      if (page * pageSize >= Number(res.data?.total || 0)) break;
    }
  } catch {
    // 保留 hydrate / 本机结果
  }

  return Array.from(map.values());
}
