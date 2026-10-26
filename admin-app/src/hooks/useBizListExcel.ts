import { useCallback, useState, type Key } from 'react';
import { message } from 'antd';
import dayjs from 'dayjs';
import {
  type ExcelColumn,
  type ImportMode,
  exportRowsToExcel,
  mergeImportedRows,
} from '@/utils/excelIo';
import {
  formatBizDateTime,
  getLocalBizRows,
  mergeLocalRemoteRows,
  setLocalBizRows,
} from '@/utils/localBizStore';
import { getStoredUser } from '@/config/apps';

type Options<T extends { id: number }> = {
  bizKey: string;
  fileName: string;
  columns: ExcelColumn[];
  matchKeys?: string[];
  /** 拉取远端全量（可选）；与本地合并后导出 */
  fetchRemote?: () => Promise<T[]>;
  /** 导出前再过滤（搜索条件等） */
  filterExportRows?: (rows: T[]) => T[];
  /** 当前勾选行；有值时优先只导出勾选 */
  getSelectedRows?: () => T[];
  /** 将 Excel 行规范为业务行字段 */
  normalizeImportRow?: (
    row: Record<string, unknown>,
    meta: { operator: string; now: string },
  ) => Record<string, unknown>;
};

/** 有勾选则导出勾选，否则导出传入的全部行 */
export function resolveExportRows<T extends { id?: number }>(
  allRows: T[],
  selectedRowKeys: Key[],
  rowKey: (row: T) => Key = (r) => r.id as Key,
): { rows: T[]; selectedOnly: boolean } {
  if (selectedRowKeys.length > 0) {
    const keySet = new Set(selectedRowKeys.map(String));
    const picked = allRows.filter((r) => keySet.has(String(rowKey(r))));
    if (picked.length) return { rows: picked, selectedOnly: true };
  }
  return { rows: allRows, selectedOnly: false };
}

export function useBizListExcel<T extends { id: number }>(options: Options<T>) {
  const {
    bizKey,
    fileName,
    columns,
    matchKeys = [],
    fetchRemote,
    filterExportRows,
    getSelectedRows,
    normalizeImportRow,
  } = options;

  const [importOpen, setImportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const openImport = useCallback(() => setImportOpen(true), []);
  const closeImport = useCallback(() => setImportOpen(false), []);

  const handleExport = useCallback(async () => {
    setExporting(true);
    try {
      const selected = getSelectedRows?.() || [];
      let rows: T[];
      let selectedOnly = false;

      if (selected.length > 0) {
        rows = selected;
        selectedOnly = true;
      } else {
        const local = getLocalBizRows<T>(bizKey);
        rows = local;
        if (fetchRemote) {
          const remote = await fetchRemote();
          rows = mergeLocalRemoteRows(local, remote);
        }
        if (filterExportRows) rows = filterExportRows(rows);
      }

      if (!rows.length) {
        message.warning(selectedOnly ? '勾选的数据无效' : '没有可导出的数据');
        return;
      }
      const stamp = dayjs().format('YYYYMMDD-HHmmss');
      exportRowsToExcel(
        rows as unknown as Record<string, unknown>[],
        columns,
        `${fileName}-${stamp}`,
      );
      message.success(selectedOnly ? `已导出勾选 ${rows.length} 条` : `已导出 ${rows.length} 条`);
    } catch (e: unknown) {
      message.error(e instanceof Error ? e.message : '导出失败');
    } finally {
      setExporting(false);
    }
  }, [bizKey, columns, fetchRemote, fileName, filterExportRows, getSelectedRows]);

  const handleImportRows = useCallback(
    async (rows: Record<string, unknown>[], mode: ImportMode) => {
      const user = getStoredUser();
      const now = formatBizDateTime();
      const operator = user.nickname || user.username || '系统';
      const existing = getLocalBizRows<T>(bizKey);
      const normalized = rows.map((r) => {
        const base = normalizeImportRow
          ? normalizeImportRow(r, { operator, now })
          : {
              ...r,
              updateTime: now,
              submitter: String(r.submitter ?? '') || operator,
              submitTime: String(r.submitTime ?? '') || now,
            };
        return base;
      });

      if (mode === 'overwrite') {
        const next = normalized.map((r, i) => ({ ...r, id: Date.now() + i })) as T[];
        setLocalBizRows(bizKey, next);
        message.success(`已覆盖导入 ${next.length} 条（仅影响本地库）`);
        setImportOpen(false);
        return { added: next.length, updated: 0 };
      }

      const { next, added, updated } = mergeImportedRows(
        existing as unknown as Record<string, unknown>[],
        normalized,
        mode,
        matchKeys,
      );
      const withIds = next.map((r, i) => {
        if (r.id != null) return r as unknown as T;
        return { ...r, id: Date.now() + i } as unknown as T;
      });
      setLocalBizRows(bizKey, withIds);
      message.success(
        mode === 'update'
          ? `导入完成：新增 ${added}，更新 ${updated}`
          : `导入完成：新增 ${added} 条`,
      );
      setImportOpen(false);
      return { added, updated };
    },
    [bizKey, matchKeys, normalizeImportRow],
  );

  return {
    importOpen,
    openImport,
    closeImport,
    exporting,
    handleExport,
    handleImportRows,
    excelColumns: columns,
  };
}
