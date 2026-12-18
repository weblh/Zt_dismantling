import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { message } from 'antd';
import { getJdyBusinessData, type JdyBusinessSyncMode } from '@/api/jdy';
import { canSyncJdyData } from '@/utils/jdySyncPermission';
import {
  clearLocalJdyOverlays,
  getLocalBizRows,
  hydrateLocalBizRowsFromServer,
  mergeLocalRemoteRows,
} from '@/utils/localBizStore';

type SyncFn = (mode?: JdyBusinessSyncMode) => Promise<{ data?: { message?: string } }>;

type Options<T> = {
  bizKey: string;
  mapRow?: (r: Record<string, unknown>) => T;
  syncFn?: SyncFn;
  pageSize?: number;
  mergeLocal?: boolean;
  /** 同步成功后清除有 dataId 的本端覆盖，强制以简道云为准 */
  overwriteLocalOnSync?: boolean;
  /** 默认排序（传给后端全量排序） */
  defaultSort?: { key: string; order: 'ascend' | 'descend' };
  /** 分字段筛选，对全量本库生效（与 PC 表头筛选同格式） */
  filters?: Array<{ field: string; op: string; value: string }>;
};

function rowId(r: { id?: number | string; dataId?: string; key?: string }) {
  return r.dataId || r.key || (r.id != null ? String(r.id) : '');
}

/** H5 业务列表：分页加载 / 搜索 / 同步 */
export function useH5BizList<T extends { id?: number | string; dataId?: string; key?: string }>(
  options: Options<T>,
) {
  const {
    bizKey,
    mapRow,
    syncFn,
    pageSize: defaultSize = 10,
    mergeLocal = true,
    overwriteLocalOnSync = false,
    defaultSort,
    filters,
  } = options;
  const filtersKey = filters?.length ? JSON.stringify(filters) : '';
  const [searchValue, setSearchValue] = useState('');
  const [keyword, setKeyword] = useState('');
  const [dataSource, setDataSource] = useState<T[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(defaultSize);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const reload = useCallback(() => {
    setPageNo(1);
    setReloadKey((k) => k + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        // 本地新增数据存在服务端 biz_local_store，先拉回再合并，否则换账号/换手机看不到
        if (mergeLocal && pageNo === 1) {
          await hydrateLocalBizRowsFromServer<{ id?: number | string }>(bizKey);
        }
        if (cancelled) return;
        let remote: T[] = [];
        let remoteTotal = 0;
        try {
          const res = await getJdyBusinessData(bizKey, {
            pageNo,
            pageSize,
            keyword: keyword || undefined,
            sortField: defaultSort?.key,
            sortOrder: defaultSort?.order,
            filters: filtersKey || undefined,
          });
          if (cancelled) return;
          const remoteRaw = (res.data?.records || []) as Record<string, unknown>[];
          remote = (mapRow ? remoteRaw.map(mapRow) : (remoteRaw as unknown as T[])) as T[];
          remoteTotal = res.data?.total || 0;
        } catch {
          // 镜像失败时仍展示已 hydrate 的本地扩展数据
          if (!mergeLocal) throw new Error('remote-load-failed');
        }
        if (mergeLocal) {
          let localRaw = getLocalBizRows<Record<string, unknown>>(bizKey);
          if (keyword) {
            const kw = keyword.toLowerCase();
            localRaw = localRaw.filter((row) => JSON.stringify(row).toLowerCase().includes(kw));
          }
          if (filters?.length) {
            localRaw = localRaw.filter((row) =>
              filters.every((f) => {
                const raw = row[f.field];
                const val = raw == null ? '' : String(raw);
                if (f.op === 'eq') {
                  if (f.field === 'settlementStatus') {
                    const settled = val === 'settled' || val === '已结账';
                    if (f.value === 'settled' || f.value === '已结账') return settled;
                    if (f.value === 'unsettled' || f.value === '未结账') return !settled;
                  }
                  return val === f.value;
                }
                if (f.op === 'contains') return val.toLowerCase().includes(f.value.toLowerCase());
                return true;
              }),
            );
          }
          // 本地行也走 mapRow，保证 /images 等字段与远端归一化一致
          const local = (
            mapRow ? localRaw.map((row) => mapRow(row)) : (localRaw as unknown as T[])
          ) as T[];
          // 后端列表已合并 biz_local；本机再合并一次作离线兜底（同 id 不重复）
          const sameRow = (a: T, b: T) => {
            const ka = rowId(a);
            const kb = rowId(b);
            if (ka && kb) return ka === kb;
            return a.id != null && b.id != null && String(a.id) === String(b.id);
          };
          const merged: T[] =
            pageNo === 1
              ? (mergeLocalRemoteRows(
                  local as { id: number | string }[],
                  remote as { id: number | string }[],
                ) as T[])
              : remote.map((r) => local.find((l) => sameRow(l, r)) || r);
          setDataSource(merged);
          const extra = local.filter((l) => !remote.some((r) => sameRow(l, r))).length;
          setTotal(remoteTotal + extra);
        } else {
          setDataSource(remote);
          setTotal(remoteTotal);
        }
      } catch {
        if (!cancelled) {
          message.error('加载失败，请稍后重试');
          setDataSource([]);
          setTotal(0);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // mapRow 由各页用模块级函数传入，保持稳定
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    bizKey,
    pageNo,
    pageSize,
    keyword,
    reloadKey,
    mergeLocal,
    defaultSort?.key,
    defaultSort?.order,
    filtersKey,
  ]);

  const handleSearch = (value?: string) => {
    setPageNo(1);
    setKeyword((value ?? searchValue).trim());
  };

  const handleSync = async (mode: JdyBusinessSyncMode = 'auto') => {
    if (!canSyncJdyData()) {
      message.warning('无同步权限');
      return;
    }
    if (!syncFn) {
      message.info('当前菜单未配置同步');
      return;
    }
    setSyncing(true);
    try {
      const res = await syncFn(mode);
      let cleared = 0;
      if (overwriteLocalOnSync) {
        try {
          cleared = await clearLocalJdyOverlays(bizKey);
        } catch {
          message.warning('简道云已同步，但清除本端覆盖失败，列表仍可能显示旧本地编辑');
        }
      }
      const base = res.data?.message || (mode === 'full' ? '全量同步成功' : '同步成功');
      message.success(
        cleared > 0 ? `${base}（已用简道云覆盖 ${cleared} 条本端编辑）` : base,
      );
      reload();
    } catch {
      message.error('同步失败');
    } finally {
      setSyncing(false);
    }
  };

  return {
    searchValue,
    setSearchValue,
    dataSource,
    setDataSource,
    total,
    setTotal,
    pageNo,
    setPageNo,
    pageSize,
    setPageSize,
    loading,
    syncing,
    reload,
    handleSearch,
    handleSync,
  };
}

export function statusTag(
  text: string,
  kind: 'success' | 'warning' | 'danger' | 'info' = 'info',
): ReactNode {
  if (!text) return null;
  const cls =
    kind === 'success'
      ? 'h5-tag h5-tag--success'
      : kind === 'warning'
        ? 'h5-tag h5-tag--warning'
        : kind === 'danger'
          ? 'h5-tag h5-tag--danger'
          : 'h5-tag h5-tag--info';
  return <span className={cls}>{text}</span>;
}

export function fmtNum(v: unknown, digits = 2) {
  if (v == null || v === '') return '—';
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: digits }) : String(v);
}

export function syncMenuItems(
  syncing: boolean,
  handleSync: (mode?: JdyBusinessSyncMode) => void,
) {
  if (!canSyncJdyData()) return [];
  return [
    {
      key: 'sync',
      label: '同步',
      disabled: syncing,
      onClick: () => void handleSync('auto'),
    },
    {
      key: 'full',
      label: '重新同步所有',
      disabled: syncing,
      onClick: () => void handleSync('full'),
    },
  ];
}
