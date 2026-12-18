/**
 * 过磅查验选号唯一入口（查验照片 / 报废入库 / 拆解 / 综合拆解）。
 * 只读本库（镜像 + biz_local），不打简道云；约定见 productionChainData.ts。
 * 优先一次请求 /biz-local/selectable/weighing；失败时再回退旧分页拉数。
 * 返回已按「最新在上」排序。
 */
import { getWeighingSelectableRows } from '@/api/bizLocal';
import { loadMergedBizRows } from '@/utils/loadMergedBizRows';
import {
  compareSelectableNewestFirst,
  entryCodeOf,
} from '@/utils/productionChainData';
import { getLocalBizRows } from '@/utils/localBizStore';

/** 打开下拉只拉最近几页；更早编号靠搜索补查（仅回退路径） */
const DEFAULT_PAGES = 3;
const KEYWORD_PAGES = 3;

const weighingSelectableInflight = new Map<string, Promise<Record<string, unknown>[]>>();

/**
 * 生产链路选入场编号：优先服务端一次返回；失败再多页拉取 + 关键字补查。
 * 可选排除某业务已占用编号（如查验照片 / 综合拆解不可重复选）。
 */
export async function loadWeighingSelectableRows(options?: {
  keyword?: string;
  maxPages?: number;
  /** 已占用编号所在业务，如 inspection-photo、comprehensive-disassembly */
  excludeUsedBizKey?: string;
  keepEntryCode?: string;
  /** 当前列表页已占用编号 */
  extraUsedCodes?: string[];
}): Promise<Record<string, unknown>[]> {
  const keyword = String(options?.keyword || '').trim();
  const keep = String(options?.keepEntryCode || '').trim();
  const excludeUsedBizKey = String(options?.excludeUsedBizKey || '').trim();
  const extraKey = (options?.extraUsedCodes || [])
    .map((c) => String(c || '').trim())
    .filter(Boolean)
    .sort()
    .join(',');
  const cacheKey = `${excludeUsedBizKey}|${keep}|${keyword}|${extraKey}`;
  const hit = weighingSelectableInflight.get(cacheKey);
  if (hit) return hit;

  const run = loadWeighingSelectableRowsUncached(options).finally(() => {
    if (weighingSelectableInflight.get(cacheKey) === run) {
      weighingSelectableInflight.delete(cacheKey);
    }
  });
  weighingSelectableInflight.set(cacheKey, run);
  return run;
}

async function loadWeighingSelectableRowsUncached(options?: {
  keyword?: string;
  maxPages?: number;
  excludeUsedBizKey?: string;
  keepEntryCode?: string;
  extraUsedCodes?: string[];
}): Promise<Record<string, unknown>[]> {
  const keyword = String(options?.keyword || '').trim();
  const keep = String(options?.keepEntryCode || '').trim();
  const excludeUsedBizKey = String(options?.excludeUsedBizKey || '').trim();

  const used = new Set<string>();
  (options?.extraUsedCodes || []).forEach((c) => {
    const code = String(c || '').trim();
    if (code && code !== keep) used.add(code);
  });

  try {
    const res = await getWeighingSelectableRows<Record<string, unknown>>({
      keepEntryCode: keep || undefined,
      keyword: keyword || undefined,
      excludeUsedBizKey: excludeUsedBizKey || undefined,
      silent: true,
      timeout: 20000,
    });
    const map = new Map<string, Record<string, unknown>>();
    const push = (row: Record<string, unknown>) => {
      const code = entryCodeOf(row);
      if (!code || used.has(code)) return;
      const prev = map.get(code);
      map.set(code, prev ? { ...prev, ...row } : row);
    };
    // 本机兜底（离线/未落库）
    getLocalBizRows<Record<string, unknown>>('weighing-inspection').forEach(push);
    (res.data || []).forEach(push);

    let rows = Array.from(map.values());
    if (keyword) {
      rows = filterByKeyword(rows, keyword);
    }
    rows.sort(compareSelectableNewestFirst);
    return rows;
  } catch {
    // 旧路径回退
  }

  return loadWeighingSelectableRowsLegacy({
    ...options,
    keyword,
    keepEntryCode: keep || undefined,
    excludeUsedBizKey: excludeUsedBizKey || undefined,
  });
}

function filterByKeyword(rows: Record<string, unknown>[], keyword: string): Record<string, unknown>[] {
  const norm = (s: unknown) =>
    String(s ?? '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '');
  const kw = norm(keyword);
  if (!kw) return rows;
  return rows.filter((r) => {
    const fields = [
      entryCodeOf(r),
      r.plateNumber,
      r.vehicleModel,
      r.supplier,
      r.weighmaster,
      r.submitter,
    ];
    return fields.some((f) => norm(f).includes(kw));
  });
}

/** 兼容旧后端：多页拉取 + 关键字补查（最多约 12 次串行请求） */
async function loadWeighingSelectableRowsLegacy(options?: {
  keyword?: string;
  maxPages?: number;
  excludeUsedBizKey?: string;
  keepEntryCode?: string;
  extraUsedCodes?: string[];
}): Promise<Record<string, unknown>[]> {
  const maxPages = Math.max(1, options?.maxPages ?? DEFAULT_PAGES);
  const keyword = String(options?.keyword || '').trim();
  const keep = String(options?.keepEntryCode || '').trim();

  const used = new Set<string>();
  (options?.extraUsedCodes || []).forEach((c) => {
    const code = String(c || '').trim();
    if (code && code !== keep) used.add(code);
  });

  const light = { skipHydrate: true as const };

  if (options?.excludeUsedBizKey) {
    const mark = (row: Record<string, unknown>) => {
      const code = entryCodeOf(row);
      if (code && code !== keep) used.add(code);
    };
    (await loadMergedBizRows(options.excludeUsedBizKey, { maxPages, ...light })).forEach(mark);
    if (keyword) {
      (
        await loadMergedBizRows(options.excludeUsedBizKey, {
          maxPages: KEYWORD_PAGES,
          keyword,
          ...light,
        })
      ).forEach(mark);
    }
  }

  const map = new Map<string, Record<string, unknown>>();
  const push = (row: Record<string, unknown>) => {
    const code = entryCodeOf(row);
    if (!code || used.has(code)) return;
    const prev = map.get(code);
    map.set(code, prev ? { ...prev, ...row } : row);
  };

  // 有关键字时只补查，避免先拉近期再 LIKE 全表
  if (!keyword) {
    (await loadMergedBizRows('weighing-inspection', { maxPages, ...light })).forEach(push);
  } else {
    (
      await loadMergedBizRows('weighing-inspection', {
        maxPages: KEYWORD_PAGES,
        keyword,
        ...light,
      })
    ).forEach(push);
  }

  let rows = Array.from(map.values());
  if (keyword) {
    rows = filterByKeyword(rows, keyword);
  }

  rows.sort(compareSelectableNewestFirst);
  return rows;
}
