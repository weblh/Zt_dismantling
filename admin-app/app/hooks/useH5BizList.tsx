import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { message } from 'antd';
import { getJdyBusinessData, type JdyBusinessSyncMode } from '@/api/jdy';
import { getLocalBizRows, mergeLocalRemoteRows } from '@/utils/localBizStore';

type SyncFn = (mode?: JdyBusinessSyncMode) => Promise<{ data?: { message?: string } }>;

type Options<T> = {
  bizKey: string;
  mapRow?: (r: Record<string, unknown>) => T;
  syncFn?: SyncFn;
  pageSize?: number;
  mergeLocal?: boolean;
};

function rowId(r: { id?: number | string; dataId?: string; key?: string }) {
  return r.dataId || r.key || (r.id != null ? String(r.id) : '');
}

/** H5 业务列表：分页加载 / 搜索 / 同步 */
export function useH5BizList<T extends { id?: number | string; dataId?: string; key?: string }>(
  options: Options<T>,
) {
  const { bizKey, mapRow, syncFn, pageSize: defaultSize = 10, mergeLocal = true } = options;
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
        const res = await getJdyBusinessData(bizKey, {
          pageNo,
          pageSize,
          keyword: keyword || undefined,
        });
        if (cancelled) return;
        const remoteRaw = (res.data?.records || []) as Record<string, unknown>[];
        const remote = (mapRow ? remoteRaw.map(mapRow) : (remoteRaw as unknown as T[])) as T[];
        if (mergeLocal && !keyword) {
          const local = getLocalBizRows<T>(bizKey);
          const merged: T[] =
            pageNo === 1
              ? (mergeLocalRemoteRows(
                  local as { id: number }[],
                  remote as { id: number }[],
                ) as T[])
              : remote.map((r) => local.find((l) => rowId(l) === rowId(r)) || r);
          setDataSource(merged);
          const extra = local.filter((l) => !remote.some((r) => rowId(r) === rowId(l))).length;
          setTotal((res.data?.total || 0) + extra);
        } else {
          setDataSource(remote);
          setTotal(res.data?.total || 0);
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
  }, [bizKey, pageNo, pageSize, keyword, reloadKey, mergeLocal]);

  const handleSearch = (value?: string) => {
    setPageNo(1);
    setKeyword((value ?? searchValue).trim());
  };

  const handleSync = async (mode: JdyBusinessSyncMode = 'auto') => {
    if (!syncFn) {
      message.info('当前菜单未配置同步');
      return;
    }
    setSyncing(true);
    try {
      const res = await syncFn(mode);
      message.success(res.data?.message || (mode === 'full' ? '全量同步成功' : '同步成功'));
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
