import type { MenuProps } from 'antd';
import { Modal, message } from 'antd';
import {
  DeleteOutlined,
  ExportOutlined,
  ImportOutlined,
  SyncOutlined,
} from '@ant-design/icons';
import type { JdyBusinessSyncMode } from '@/api/jdy';
import {
  type ExcelColumn,
  exportRowsToExcel,
  mergeImportedRows,
  parseExcelToObjects,
} from '@/utils/excelIo';
import { canSyncJdyData } from '@/utils/jdySyncPermission';
import {
  addLocalBizRow,
  getLocalBizRows,
  setLocalBizRows,
} from '@/utils/localBizStore';
import { moveBizRowsToRecycleBin } from '@/utils/bizSoftDelete';
import dayjs from 'dayjs';

type MoreOpts = {
  syncing?: boolean;
  onSync?: (mode: JdyBusinessSyncMode) => void | Promise<void>;
  onExport?: () => void;
  onImport?: () => void;
  selectedCount?: number;
  onDeleteSelected?: () => void;
  extra?: MenuProps['items'];
};

/** H5 列表「更多」：同步 / 导出 / 导入 / 删除已选 */
export function buildH5BizMoreItems(opts: MoreOpts): MenuProps['items'] {
  const items: NonNullable<MenuProps['items']> = [];
  if (opts.onSync && canSyncJdyData()) {
    items.push(
      {
        key: 'sync',
        icon: <SyncOutlined spin={!!opts.syncing} />,
        label: '同步',
        disabled: opts.syncing,
        onClick: () => void opts.onSync?.('auto'),
      },
      {
        key: 'full',
        icon: <SyncOutlined spin={!!opts.syncing} />,
        label: '重新同步所有',
        disabled: opts.syncing,
        onClick: () => void opts.onSync?.('full'),
      },
    );
  }
  if (opts.onExport) {
    items.push({
      key: 'export',
      icon: <ExportOutlined />,
      label: '导出',
      onClick: opts.onExport,
    });
  }
  if (opts.onImport) {
    items.push({
      key: 'import',
      icon: <ImportOutlined />,
      label: '导入',
      onClick: opts.onImport,
    });
  }
  if (opts.onDeleteSelected) {
    const n = opts.selectedCount || 0;
    items.push({
      key: 'delete',
      icon: <DeleteOutlined />,
      label: n ? `删除已选(${n})` : '删除已选',
      danger: true,
      onClick: opts.onDeleteSelected,
    });
  }
  if (opts.extra?.length) items.push(...opts.extra);
  return items;
}

/** 导出当前页（或传入行）为 xlsx */
export function h5ExportRows(
  rows: Record<string, unknown>[],
  columns: ExcelColumn[],
  fileName: string,
) {
  if (!rows.length) {
    message.warning('没有可导出的数据');
    return;
  }
  const stamp = dayjs().format('YYYYMMDD-HHmmss');
  exportRowsToExcel(rows, columns, `${fileName}-${stamp}`);
  message.success(`已导出 ${rows.length} 条`);
}

function pickExcelFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.xlsx,.xls';
    input.style.display = 'none';
    input.onchange = () => {
      const file = input.files?.[0] || null;
      input.remove();
      resolve(file);
    };
    input.oncancel = () => {
      input.remove();
      resolve(null);
    };
    document.body.appendChild(input);
    input.click();
  });
}

/**
 * H5 简易导入：选 Excel → 按列映射 → 追加到本地库（update 模式按 matchKeys 匹配）。
 * 复杂覆盖/模板下载仍建议电脑端。
 */
export async function h5ImportExcelToLocal<T extends { id: number }>(options: {
  bizKey: string;
  columns: ExcelColumn[];
  matchKeys: string[];
  /** 导入行补全默认字段 */
  normalizeRow?: (row: Record<string, unknown>) => Omit<T, 'id'> & Partial<Pick<T, 'id'>>;
  onDone?: () => void;
}) {
  const file = await pickExcelFile();
  if (!file) return;
  try {
    const imported = await parseExcelToObjects(file, options.columns);
    if (!imported.length) {
      message.warning('文件中没有有效数据');
      return;
    }
    const existing = getLocalBizRows<T>(options.bizKey) as unknown as Record<string, unknown>[];
    const { next, added, updated } = mergeImportedRows(
      existing,
      imported,
      'update',
      options.matchKeys,
    );
    const stamped = next.map((row, i) => {
      const base = options.normalizeRow
        ? options.normalizeRow(row)
        : (row as Omit<T, 'id'> & Partial<Pick<T, 'id'>>);
      const id =
        typeof (base as { id?: number }).id === 'number'
          ? (base as { id: number }).id
          : typeof row.id === 'number'
            ? row.id
            : Date.now() + i;
      return { ...base, id } as T;
    });
    setLocalBizRows(options.bizKey, stamped);
    message.success(`导入完成：新增 ${added}，更新 ${updated}`);
    options.onDone?.();
  } catch {
    message.error('导入失败，请检查文件格式');
  }
}

export function confirmDeleteSelected(options: {
  bizKey: string;
  ids: number[];
  rows?: Array<{ id?: number | string; dataId?: string; entryCode?: string; code?: string }>;
  onDone?: () => void;
}) {
  if (!options.ids.length) {
    message.warning('请先勾选要删除的记录');
    return;
  }
  Modal.confirm({
    title: `删除 ${options.ids.length} 条记录？`,
    content: '将移入回收站，可在电脑端「系统管理 → 回收站」恢复。',
    okText: '移入回收站',
    okButtonProps: { danger: true },
    onOk: async () => {
      const idSet = new Set(options.ids.map(String));
      const rows =
        options.rows?.filter((r) => r.id != null && idSet.has(String(r.id))) ||
        options.ids.map((id) => ({ id }));
      const count = await moveBizRowsToRecycleBin(options.bizKey, rows);
      message.success(`已移入回收站 ${count} 条`);
      options.onDone?.();
    },
  });
}

/** 快捷：把一行追加到本地（导入单条兜底） */
export function h5AppendLocalRow<T extends { id: number }>(
  bizKey: string,
  row: Omit<T, 'id'> & Partial<Pick<T, 'id'>>,
) {
  return addLocalBizRow<T>(bizKey, row);
}
