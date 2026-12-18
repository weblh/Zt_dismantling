import request from '@/utils/request';

/** 从服务端拉取某业务键的本地扩展数据；slim 时只保留选号字段，供跨端挑顶等使用 */
export function getBizLocalRows<T>(
  bizKey: string,
  opts?: { timeout?: number; slim?: boolean; silent?: boolean },
) {
  return request<T[]>({
    url: `/biz-local/${encodeURIComponent(bizKey)}/rows`,
    method: 'get',
    params: opts?.slim ? { slim: true } : undefined,
    timeout: opts?.timeout,
    silent: opts?.silent,
  });
}

/** 一次拉取多个 bizKey（通用）；挑顶选号请用 getPickTopSelectableRows */
export function getBizLocalRowsBatch<T = Record<string, unknown>>(
  bizKeys: string[],
  opts?: { timeout?: number; slim?: boolean; silent?: boolean },
) {
  const keys = [...new Set(bizKeys.map((k) => String(k || '').trim()).filter(Boolean))];
  return request<Record<string, T[]>>({
    url: `/biz-local/rows/batch`,
    method: 'get',
    params: {
      keys: keys.join(','),
      slim: opts?.slim === false ? false : true,
    },
    timeout: opts?.timeout ?? 20000,
    silent: opts?.silent,
  });
}

/** 挑顶选号：服务端已按入场编号去重并排除已挑顶，只打一次 */
export function getPickTopSelectableRows<T = Record<string, unknown>>(opts?: {
  keepEntryCode?: string;
  keyword?: string;
  timeout?: number;
  silent?: boolean;
}) {
  return request<T[]>({
    url: `/biz-local/selectable/pick-top`,
    method: 'get',
    params: {
      keepEntryCode: opts?.keepEntryCode || undefined,
      keyword: opts?.keyword || undefined,
    },
    timeout: opts?.timeout ?? 20000,
    silent: opts?.silent,
  });
}

/** 过磅入场编号选号：服务端一次去重/排除已占用，关键字不扫 raw_data */
export function getWeighingSelectableRows<T = Record<string, unknown>>(opts?: {
  keepEntryCode?: string;
  keyword?: string;
  excludeUsedBizKey?: string;
  timeout?: number;
  silent?: boolean;
}) {
  return request<T[]>({
    url: `/biz-local/selectable/weighing`,
    method: 'get',
    params: {
      keepEntryCode: opts?.keepEntryCode || undefined,
      keyword: opts?.keyword || undefined,
      excludeUsedBizKey: opts?.excludeUsedBizKey || undefined,
    },
    timeout: opts?.timeout ?? 20000,
    silent: opts?.silent,
  });
}

/** 将本地扩展数据按行合并同步到服务端（同 id 覆盖，其它行保留） */
export function putBizLocalRows<T>(bizKey: string, rows: T[]) {
  return request<null>({
    url: `/biz-local/${encodeURIComponent(bizKey)}/rows`,
    method: 'put',
    data: rows,
    // 含照片时体可能较大，放宽超时
    timeout: 60000,
  });
}

/** 删除服务端对应的本地扩展数据行 */
export function deleteBizLocalServerRows<T extends number | string>(bizKey: string, ids: T[]) {
  return request<null>({
    url: `/biz-local/${encodeURIComponent(bizKey)}/rows/delete`,
    method: 'post',
    data: ids,
  });
}
