import { useCallback, useEffect, useState } from 'react';
import {
  getLocalBizRows,
  addLocalBizRow,
  upsertLocalBizRow,
  flushBizLocalServerSync,
  formatBizDateTime,
  hydrateLocalBizRowsFromServer,
} from '@/utils/localBizStore';
import { moveBizRowsToRecycleBin } from '@/utils/bizSoftDelete';
import { getStoredUser } from '@/config/apps';
import type { DataScope } from '@/components/DataScopeDropdown';

function parseDeptTokens(raw?: string): string[] {
  if (!raw) return [];
  return String(raw)
    .replace(/[\[\]"]/g, '')
    .split(/[,，;；\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function matchDeptScope(row: Record<string, unknown>, userDeptIds: string, userDepartment?: string): boolean {
  const tokens = parseDeptTokens(userDeptIds);
  const rowDeptIds = String(row.deptIds || row.deptId || '');
  const rowDeptName = String(row.department || row.departmentName || row.deptName || '');
  if (tokens.length > 0 && rowDeptIds) {
    return tokens.some((t) => rowDeptIds.includes(t));
  }
  if (userDepartment && rowDeptName) {
    return rowDeptName.includes(userDepartment) || userDepartment.includes(rowDeptName);
  }
  // 无部门信息时：本部门范围回退为「本人」以免误看全部
  const me = getStoredUser().nickname || getStoredUser().username || '';
  const submitter = String(row.submitter || '');
  return !!me && (submitter === me || submitter.includes(me));
}

function applyScopeFilter<T>(rows: T[], dataScope: DataScope, me: string, user: ReturnType<typeof getStoredUser>): T[] {
  if (dataScope === 'self' && me) {
    return rows.filter((row) => {
      const submitter = String((row as Record<string, unknown>).submitter || '');
      return submitter === me || submitter.includes(me);
    });
  }
  if (dataScope === 'dept') {
    return rows.filter((row) => matchDeptScope(row as Record<string, unknown>, user.deptIds || '', user.department));
  }
  return rows;
}

export function useBizDataWithLocal<T extends { id: number }>(
  bizKey: string,
  options?: { dataScope?: DataScope },
) {
  const [dataSource, setDataSource] = useState<T[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const [keyword, setKeyword] = useState('');
  const [dataScope, setDataScope] = useState<DataScope>(options?.dataScope || 'all');

  const fetchData = useCallback(async () => {
    setLoading(true);
    const user = getStoredUser();
    const me = user.nickname || user.username || '';
    try {
      await hydrateLocalBizRowsFromServer<T>(bizKey);
      let local = getLocalBizRows<T>(bizKey);
      if (keyword) {
        local = local.filter((row) => JSON.stringify(row).toLowerCase().includes(keyword.toLowerCase()));
      }
      local = applyScopeFilter(local, dataScope, me, user);
      const start = (pageNo - 1) * pageSize;
      setDataSource(local.slice(start, start + pageSize));
      setTotal(local.length);
    } finally {
      setLoading(false);
    }
  }, [bizKey, pageNo, pageSize, keyword, dataScope]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const onSearch = (value: string) => {
    setSearchValue(value);
    setPageNo(1);
    setKeyword(value.trim());
  };

  const appendLocal = useCallback(
    async (row: Omit<T, 'id'> & Partial<Pick<T, 'id'>>) => {
      const user = getStoredUser();
      const now = formatBizDateTime();
      const withMeta = {
        ...row,
        submitter: (row as Record<string, unknown>).submitter || user.nickname || user.username || '系统',
        submitTime: (row as Record<string, unknown>).submitTime || now,
        updateTime: (row as Record<string, unknown>).updateTime || now,
        deptIds: (row as Record<string, unknown>).deptIds || user.deptIds || '',
        department: (row as Record<string, unknown>).department || user.department || '',
      } as Omit<T, 'id'> & Partial<Pick<T, 'id'>>;
      const saved = addLocalBizRow<T>(bizKey, withMeta);
      await flushBizLocalServerSync(bizKey, [saved]);
      await fetchData();
      return saved;
    },
    [bizKey, fetchData],
  );

  const removeLocal = useCallback(
    async (ids: number[]) => {
      const idSet = new Set(ids.map(String));
      const rows = getLocalBizRows<T>(bizKey).filter((r) => idSet.has(String(r.id)));
      const payload = rows.length ? rows : ids.map((id) => ({ id } as T));
      await moveBizRowsToRecycleBin(bizKey, payload);
      await fetchData();
    },
    [bizKey, fetchData],
  );

  const upsertLocal = useCallback(
    async (row: T) => {
      const user = getStoredUser();
      const now = formatBizDateTime();
      const prev = row as Record<string, unknown>;
      const withMeta = {
        ...row,
        updateTime: now,
        submitter: prev.submitter || user.nickname || user.username || '系统',
      } as T;
      const saved = upsertLocalBizRow<T>(bizKey, withMeta);
      await flushBizLocalServerSync(bizKey, [saved]);
      await fetchData();
      return saved;
    },
    [bizKey, fetchData],
  );

  return {
    dataSource,
    total,
    pageNo,
    pageSize,
    loading,
    searchValue,
    setSearchValue,
    setPageNo,
    setPageSize,
    onSearch,
    reload: fetchData,
    appendLocal,
    upsertLocal,
    removeLocal,
    dataScope,
    setDataScope,
    allRows: () => getLocalBizRows<T>(bizKey),
  };
}
