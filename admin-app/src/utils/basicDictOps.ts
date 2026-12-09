import {
  createDictItem,
  deactivateDictItems,
  updateDictItem,
  type DictItemInfo,
} from '@/api/dicts';
import { BIZ_KEY_TO_DICT_TYPE, hydrateBizFromDictServer } from '@/utils/dictHydrate';
import { deleteLocalBizRows, formatBizDateTime } from '@/utils/localBizStore';
import { getStoredUser } from '@/config/apps';

function submitterName() {
  const user = getStoredUser();
  return user.nickname || user.username || '系统';
}

function metaExtra(extra?: Record<string, unknown>) {
  const now = new Date().toISOString();
  return JSON.stringify({
    _submitter: submitterName(),
    _createTime: now,
    _updateTime: now,
    ...(extra || {}),
  });
}

/** 删除基础资料：先软删 sys_dict，再清本地缓存，避免 refresh 后又从字典灌回来 */
export async function deleteBasicDictRows(bizKey: string, ids: number[]) {
  const unique = [...new Set(ids.map(Number).filter((n) => Number.isFinite(n) && n > 0))];
  if (!unique.length) return { removed: 0 };
  const typeCode = BIZ_KEY_TO_DICT_TYPE[bizKey];
  let removed = 0;
  if (typeCode) {
    try {
      const res = await deactivateDictItems(unique);
      removed = Number(res.data?.removed || 0);
    } catch {
      // 未登录/离线时仍清理本地
    }
  }
  deleteLocalBizRows(bizKey, unique);
  // 强制按字典重灌，确保已删项不会因 preferLocal 残留
  await hydrateBizFromDictServer(bizKey, { conflict: 'preferDict' });
  return { removed };
}

/** 新增基础资料字典项并刷新本地缓存 */
export async function createBasicDictItem(
  bizKey: string,
  itemLabel: string,
  options?: { itemValue?: string; extra?: Record<string, unknown> },
): Promise<DictItemInfo | null> {
  const typeCode = BIZ_KEY_TO_DICT_TYPE[bizKey];
  if (!typeCode) return null;
  const label = itemLabel.trim();
  if (!label) throw new Error('名称不能为空');
  const res = await createDictItem({
    typeCode,
    itemLabel: label,
    itemValue: (options?.itemValue || label).trim(),
    extraJson: metaExtra(options?.extra),
  });
  await hydrateBizFromDictServer(bizKey, { conflict: 'preferDict' });
  return res.data || null;
}

/** 更新基础资料字典项并刷新本地缓存 */
export async function updateBasicDictItem(
  bizKey: string,
  id: number,
  itemLabel: string,
  options?: { itemValue?: string; extra?: Record<string, unknown> },
): Promise<DictItemInfo | null> {
  const typeCode = BIZ_KEY_TO_DICT_TYPE[bizKey];
  if (!typeCode) return null;
  const label = itemLabel.trim();
  if (!label) throw new Error('名称不能为空');
  const extra = options?.extra
    ? JSON.stringify({
        ...options.extra,
        _submitter: submitterName(),
        _updateTime: new Date().toISOString(),
      })
    : undefined;
  const res = await updateDictItem(id, {
    itemLabel: label,
    itemValue: (options?.itemValue || label).trim(),
    ...(extra ? { extraJson: extra } : {}),
  });
  await hydrateBizFromDictServer(bizKey, { conflict: 'preferDict' });
  return res.data || null;
}

export function touchLocalUpdateTime() {
  return formatBizDateTime();
}
