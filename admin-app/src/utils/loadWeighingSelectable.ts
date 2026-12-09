/**
 * 过磅查验选号唯一入口（查验照片 / 报废入库 / 拆解 / 综合拆解）。
 * 只读本库（镜像 + biz_local），不打简道云；约定见 productionChainData.ts。
 * 返回已按「最新在上」排序。
 */
import { loadMergedBizRows } from '@/utils/loadMergedBizRows';
import {
  compareSelectableNewestFirst,
  entryCodeOf,
} from '@/utils/productionChainData';

/** 打开下拉只拉最近几页；更早编号靠搜索补查，避免手机端卡住 */
const DEFAULT_PAGES = 3;
const KEYWORD_PAGES = 3;

/**
 * 生产链路选入场编号：过磅查验（含 biz_local）多页拉取 + 关键字服务端补查。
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

  (await loadMergedBizRows('weighing-inspection', { maxPages, ...light })).forEach(push);
  if (keyword) {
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
    const norm = (s: unknown) =>
      String(s ?? '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '');
    const kw = norm(keyword);
    if (kw) {
      rows = rows.filter((r) => {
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
  }

  rows.sort(compareSelectableNewestFirst);
  return rows;
}
