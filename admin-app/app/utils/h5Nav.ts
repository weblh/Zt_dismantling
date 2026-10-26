import type { NavigateFunction } from 'react-router-dom';
import { withH5Prefix } from '@/utils/h5Path';

function normalizeBizPath(bizLogicalPath: string) {
  const p = bizLogicalPath.startsWith('/') ? bizLogicalPath : `/${bizLogicalPath}`;
  return p.replace(/\/+$/, '');
}

/** 打开 H5 新增/编辑二级页：`/H5/{biz}/form`，编辑带 `?id=` */
export function h5OpenForm(
  navigate: NavigateFunction,
  bizLogicalPath: string,
  options?: { id?: string | number; title?: string; record?: Record<string, unknown> },
) {
  const base = normalizeBizPath(bizLogicalPath);
  const id = options?.id;
  const search = id != null && String(id) !== '' ? `?id=${encodeURIComponent(String(id))}` : '';
  const title = options?.title || (id != null && String(id) !== '' ? '编辑' : '新增');
  navigate(`${withH5Prefix(base)}/form${search}`, {
    state: { tabTitle: title, record: options?.record },
  });
}

/** 打开 H5 详情二级页：`/H5/{biz}/detail?id=` */
export function h5OpenDetail(
  navigate: NavigateFunction,
  bizLogicalPath: string,
  id: string | number,
  options?: { title?: string; record?: Record<string, unknown> },
) {
  const base = normalizeBizPath(bizLogicalPath);
  const title = options?.title || '详情';
  navigate(`${withH5Prefix(base)}/detail?id=${encodeURIComponent(String(id))}`, {
    state: { tabTitle: title, record: options?.record },
  });
}

/** 保存成功后回列表（优先 history 返回） */
export function h5BackToList(navigate: NavigateFunction, listLogicalPath?: string) {
  if (window.history.length > 1) {
    navigate(-1);
    return;
  }
  if (listLogicalPath) {
    navigate(withH5Prefix(normalizeBizPath(listLogicalPath)), { replace: true });
  }
}
