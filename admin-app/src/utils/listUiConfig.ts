import { getStoredUser } from '@/config/apps';

/** 全局列表 UI 配置（列宽/列序/搜索字段等） */

/** 升版本会清空本机列宽/列序缓存，便于新默认列宽立即生效 */
export const LIST_UI_CONFIG_VERSION = 3 as const;
const STORAGE_PREFIX = 'admin-list-ui-config-v3';

export type PageListKey = string;

export interface PageListConfig {
  /** 搜索区：用户勾选后展示的字段 key */
  searchFieldKeys?: string[];
  /** 列顺序：dataIndex / key */
  columnOrder?: string[];
  /** 列宽：key → px */
  columnWidths?: Record<string, number>;
  /** 用户隐藏的列 key */
  hiddenColumns?: string[];
  /** 用户额外冻结到左侧的列 key（不含原本 fixed 的列） */
  frozenColumns?: string[];
  updatedAt?: string;
}

export interface ListUiConfigRoot {
  version: typeof LIST_UI_CONFIG_VERSION;
  pages: Record<PageListKey, PageListConfig>;
}

function storageKey(userId?: string | number): string {
  const uid = userId ?? getStoredUser().id ?? getStoredUser().username ?? 'anon';
  return `${STORAGE_PREFIX}:${uid}`;
}

function emptyRoot(): ListUiConfigRoot {
  return { version: LIST_UI_CONFIG_VERSION, pages: {} };
}

/** 去掉 undefined，避免 JSON 丢键后把已有配置“洗掉” */
function compactPatch(patch: Partial<PageListConfig>): Partial<PageListConfig> {
  const next: Record<string, unknown> = {};
  Object.entries(patch).forEach(([k, v]) => {
    if (v !== undefined) next[k] = v;
  });
  return next as Partial<PageListConfig>;
}

export function readListUiConfigRoot(): ListUiConfigRoot {
  try {
    const raw = localStorage.getItem(storageKey());
    if (!raw) return emptyRoot();
    const parsed = JSON.parse(raw) as ListUiConfigRoot;
    if (!parsed || parsed.version !== LIST_UI_CONFIG_VERSION || typeof parsed.pages !== 'object') {
      return emptyRoot();
    }
    return parsed;
  } catch {
    return emptyRoot();
  }
}

export function writeListUiConfigRoot(root: ListUiConfigRoot) {
  localStorage.setItem(storageKey(), JSON.stringify(root));
}

export function getPageListConfig(pageKey: PageListKey): PageListConfig {
  return readListUiConfigRoot().pages[pageKey] || {};
}

export function setPageListConfig(pageKey: PageListKey, patch: Partial<PageListConfig>) {
  const root = readListUiConfigRoot();
  const prev = root.pages[pageKey] || {};
  root.pages[pageKey] = {
    ...prev,
    ...compactPatch(patch),
    updatedAt: new Date().toISOString(),
  };
  writeListUiConfigRoot(root);
  return root.pages[pageKey];
}

/** 清除某页列相关设置（保留 searchFieldKeys 除非一并清） */
export function resetPageColumnConfig(pageKey: PageListKey, options?: { clearSearchFields?: boolean }) {
  const root = readListUiConfigRoot();
  const prev = root.pages[pageKey];
  if (!prev) return;
  const next: PageListConfig = {};
  if (!options?.clearSearchFields && prev.searchFieldKeys) {
    next.searchFieldKeys = prev.searchFieldKeys;
  }
  if (Object.keys(next).length === 0) {
    delete root.pages[pageKey];
  } else {
    next.updatedAt = new Date().toISOString();
    root.pages[pageKey] = next;
  }
  writeListUiConfigRoot(root);
}

export function setPageSearchFieldKeys(pageKey: PageListKey, searchFieldKeys: string[]) {
  return setPageListConfig(pageKey, { searchFieldKeys });
}
