import { Modal, message } from 'antd';
import { softDeleteBizRows, type SoftDeleteRow } from '@/api/bizRecycle';
import { getLocalBizRows } from '@/utils/localBizStore';

const STORAGE_PREFIX =
  (import.meta.env.VITE_APP_MODE || '').trim() === 'bargain'
    ? 'biz-local-bargain-'
    : 'biz-local-';

type SoftDeleteable = {
  id?: number | string;
  dataId?: string;
  entryCode?: string;
  code?: string;
};

function rowId(row: { id?: number | string }): string {
  return row.id == null ? '' : String(row.id);
}

/**
 * 移入回收站：先调服务端软删除（含镜像墓碑），再清理本机缓存，避免硬删 API。
 */
export async function moveBizRowsToRecycleBin<T extends SoftDeleteable>(
  bizKey: string,
  rows: T[],
): Promise<number> {
  if (!rows.length) return 0;
  const items: SoftDeleteRow[] = rows.map((row) => ({
    id: row.id as number | string,
    dataId: row.dataId != null ? String(row.dataId) : undefined,
    entryCode: row.entryCode != null ? String(row.entryCode) : row.code != null ? String(row.code) : undefined,
    payload: row as unknown as Record<string, unknown>,
  }));
  const res = await softDeleteBizRows(bizKey, items);
  const idSet = new Set(rows.map(rowId).filter(Boolean));
  try {
    const local = getLocalBizRows<T>(bizKey);
    const next = local.filter((r) => !idSet.has(rowId(r)));
    localStorage.setItem(STORAGE_PREFIX + bizKey, JSON.stringify(next));
  } catch {
    // 本机清理失败不影响服务端墓碑
  }
  return res.data?.count ?? rows.length;
}

/** 列表页统一删除确认：按勾选行移入回收站 */
export function confirmMoveToRecycleBin<T extends SoftDeleteable>(options: {
  bizKey: string;
  selectedKeys: Array<string | number>;
  dataSource: T[];
  label?: string;
  canDelete?: boolean;
  onDone?: () => void;
}) {
  if (options.canDelete === false) {
    message.warning('无删除权限');
    return;
  }
  if (!options.selectedKeys.length) {
    message.warning('请先选择要删除的数据');
    return;
  }
  const idSet = new Set(options.selectedKeys.map(String));
  const rows = options.dataSource.filter((r) => r.id != null && idSet.has(String(r.id)));
  if (!rows.length) {
    message.warning('勾选的数据不在当前列表中，请重新勾选');
    return;
  }
  const label = options.label || '数据';
  Modal.confirm({
    title: '确认删除',
    content: `将选中的 ${rows.length} 条${label}移入回收站，可在「系统管理 → 回收站」恢复。`,
    okText: '移入回收站',
    okType: 'danger',
    cancelText: '取消',
    onOk: async () => {
      const count = await moveBizRowsToRecycleBin(options.bizKey, rows);
      message.success(`已移入回收站 ${count} 条`);
      options.onDone?.();
    },
  });
}
