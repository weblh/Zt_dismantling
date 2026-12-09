import request from '@/utils/request';

export interface BizRecycleItem {
  id: number;
  bizKey: string;
  bizLabel?: string;
  recordId: string;
  dataId?: string;
  entryCode?: string;
  title?: string;
  status?: string;
  deletedBy?: number;
  deletedByName?: string;
  deletedAt?: string;
}

export interface SoftDeleteRow {
  id: number | string;
  dataId?: string;
  entryCode?: string;
  payload?: Record<string, unknown>;
}

export function listBizRecycle(params?: { bizKey?: string; keyword?: string; limit?: number }) {
  return request<BizRecycleItem[]>({
    url: '/biz-recycle/list',
    method: 'get',
    params,
  });
}

export function getBizRecycleBizKeys() {
  return request<Record<string, string>>({
    url: '/biz-recycle/biz-keys',
    method: 'get',
  });
}

export function softDeleteBizRows(bizKey: string, items: SoftDeleteRow[]) {
  return request<{ count: number }>({
    url: `/biz-recycle/${encodeURIComponent(bizKey)}/soft-delete`,
    method: 'post',
    data: { items },
  });
}

export function restoreBizRecycle(ids: number[]) {
  return request<{ count: number }>({
    url: '/biz-recycle/restore',
    method: 'post',
    data: ids,
  });
}

export function purgeBizRecycle(ids: number[]) {
  return request<{ count: number }>({
    url: '/biz-recycle/purge',
    method: 'post',
    data: ids,
  });
}
