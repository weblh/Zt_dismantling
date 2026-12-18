/**
 * 生产链路数据同源约定（强制，勿拆散）：
 *
 * 1. 下游「选入场编号」必须复用本文件（或 loadWeighingSelectableRows）拉上游，
 *    禁止页面内再手写一套拉数 + 合并逻辑，否则必再出现「列表有、选号没有」。
 * 2. 选号 / 列表只读本库（镜像表 + biz_local），禁止实时请求简道云；缺历史请点「同步」入库。
 * 3. PC / H5 新增/编辑只写本系统 biz_local（不向简道云创建）；「同步」仅单向拉简道云历史。
 *
 * 选号上游映射：
 * - 过磅查验 → 查验照片 / 报废入库 / 拆解 / 综合拆解  → loadWeighingSelectableRows
 *   （优先一次 /biz-local/selectable/weighing，与挑顶同模式）
 * - 挑顶照片 ← 过磅查验 + 报废入库 + 查验照片（有图则带出）→ loadPickTopSelectableRows
 *   不要求先做查验/入库顺序；近 2 天未挑顶即可选，有查验图则自动带图。
 */
import { getLocalBusinessData } from '@/api/jdy';
import {
  getLocalBizRows,
  hydrateLocalBizRowsFromServer,
  mergeLocalRemoteRows,
} from '@/utils/localBizStore';

const INSPECTION_BIZ = 'inspection-photo';
const WEIGHING_BIZ = 'weighing-inspection';
const SCRAP_BIZ = 'scrapped-vehicle';
export type InspectionListRow = {
  id: number;
  dataId?: string;
  entryCode: string;
  plateNumber?: string;
  images: string[];
  submitter: string;
  submitTime: string;
  updateTime: string;
};

export type PickTopSelectableRow = {
  key: string;
  entryCode: string;
  images: string[];
  weighDate: string;
  vehicleModel: string;
  supplier: string;
  submitter: string;
  submitTime: string;
  updateTime: string;
};

/** 统一图片字段解析（列表 / 选号必须同一套） */
export function normalizeBizImages(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => {
        if (typeof item === 'string') return String(item).trim();
        if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          return String(obj.url || obj.previewUrl || obj.thumbUrl || '').trim();
        }
        return '';
      })
      .filter(Boolean);
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return normalizeBizImages(parsed);
    } catch {
      // ignore
    }
    return raw
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean);
  }
  return [];
}

/** 入场编号：优先 entryCode（过磅行的 code 可能是其它业务码） */
export function entryCodeOf(row: Record<string, unknown>): string {
  const entry = String(row.entryCode || '').trim();
  if (entry) return entry;
  return String(row.code || '').trim();
}

/** 入场编号尾部数字（如 6K0574 → 574），用于选号「最新在上」兜底 */
export function entryCodeSeq(code: string): number {
  const m = String(code || '').trim().match(/(\d+)\s*$/);
  if (!m) return 0;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : 0;
}

/**
 * 业务时间若整体偏早/偏晚超过约 300 天（生产常见：单据写 2024、系统年 2026），
 * 按月日对齐到当前年，避免「近 2 天」过滤与排序把当天新单丢掉。
 */
export function normalizeBizTimeMs(ms: number, now = Date.now()): number {
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  const dayMs = 24 * 60 * 60 * 1000;
  const skew = ms - now;
  if (Math.abs(skew) <= 300 * dayMs) return ms;
  const d = new Date(ms);
  const fixed = new Date(now);
  fixed.setMonth(d.getMonth(), d.getDate());
  fixed.setHours(d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
  let out = fixed.getTime();
  if (out - now > 2 * dayMs) {
    fixed.setFullYear(fixed.getFullYear() - 1);
    out = fixed.getTime();
  }
  return out;
}

/**
 * 选号排序用时间：提交/更新/过磅日期取最大；无时间则用 id。
 * 空时间不要当成「现在」，否则会打乱真实先后。
 */
export function selectableTimeMs(row: Record<string, unknown>): number {
  let best = 0;
  for (const key of ['submitTime', 'updateTime', 'weighDate', 'createTime'] as const) {
    const raw = String(row[key] ?? '').trim();
    if (!raw) continue;
    const normalized = raw.includes('T') ? raw : raw.replace(/-/g, '/');
    const parsed = Date.parse(normalized);
    if (Number.isNaN(parsed)) continue;
    const ms = normalizeBizTimeMs(parsed);
    if (ms > best) best = ms;
  }
  if (best > 0) return best;
  const id = Number(row.id);
  return Number.isFinite(id) && id > 0 ? id : 0;
}

/** 入场编号选号统一：最新在上（时间 ↓，编号序号 ↓） */
export function compareSelectableNewestFirst(
  a: Record<string, unknown>,
  b: Record<string, unknown>,
): number {
  const tb = selectableTimeMs(b);
  const ta = selectableTimeMs(a);
  if (tb !== ta) return tb - ta;
  const cb = entryCodeOf(b);
  const ca = entryCodeOf(a);
  const sb = entryCodeSeq(cb);
  const sa = entryCodeSeq(ca);
  if (sb !== sa) return sb - sa;
  return cb.localeCompare(ca, 'zh');
}

/** 滚动 N*24h 与近 N 自然日 0 点取更早起点，避免漏当天新增 */
export function recentCutoffMs(days: number, now = Date.now()): number {
  const n = Math.max(1, days);
  const rolling = now - n * 24 * 60 * 60 * 1000;
  const cal = new Date(now);
  cal.setHours(0, 0, 0, 0);
  cal.setDate(cal.getDate() - (n - 1));
  return Math.min(rolling, cal.getTime());
}

export function rowTimeMs(row: Record<string, unknown>, now = Date.now()): number {
  const raw = String(row.submitTime || row.updateTime || row.weighDate || '').trim();
  if (!raw) return now;
  const normalized = raw.includes('T') ? raw : raw.replace(/-/g, '/');
  const parsed = Date.parse(normalized);
  if (Number.isNaN(parsed)) return now;
  return normalizeBizTimeMs(parsed, now);
}

export function isBizRowWithinRecentDays(
  row: Record<string, unknown>,
  days: number,
  now = Date.now(),
): boolean {
  if (days <= 0) return true;
  return rowTimeMs(row, now) >= recentCutoffMs(days, now);
}

function mapInspectionRecord(row: Record<string, unknown>): InspectionListRow | null {
  if (row.id == null || String(row.id).trim() === '') return null;
  return {
    id: Number(row.id),
    dataId: row.dataId ? String(row.dataId) : undefined,
    entryCode: String(row.entryCode || row.code || ''),
    plateNumber: String(row.plateNumber || ''),
    images: normalizeBizImages(row.images ?? row.photos ?? row.inspectionPhotos),
    submitter: String(row.submitter || ''),
    submitTime: String(row.submitTime || ''),
    updateTime: String(row.updateTime || ''),
  };
}

/**
 * 查验照片列表唯一拉数入口（分页）。
 * 挑顶选号、其它依赖查验的下游必须用本函数或 loadPickTopSelectableRows，勿复制。
 */
export async function loadInspectionListPage(options?: {
  pageNo?: number;
  pageSize?: number;
  keyword?: string;
  sortField?: string;
  sortOrder?: 'ascend' | 'descend';
  filters?: string;
}): Promise<{ records: InspectionListRow[]; total: number }> {
  const pageNo = Math.max(1, options?.pageNo ?? 1);
  const pageSize = Math.min(Math.max(options?.pageSize ?? 20, 1), 100);
  const keyword = String(options?.keyword || '').trim();
  const serverQuery = Boolean(options?.sortField || options?.filters);

  if (pageNo === 1) {
    // 生产环境：打开查验列表会把本机独有行回写本库，挑顶 H5 才能选到
    await hydrateLocalBizRowsFromServer(INSPECTION_BIZ);
  }

  let remote: InspectionListRow[] = [];
  let remoteTotal = 0;
  try {
    // 只读本库（镜像 + biz_local），不打简道云；有表头筛选/排序时走后端全量
    const res = await getLocalBusinessData(INSPECTION_BIZ, {
      pageNo,
      pageSize,
      keyword: keyword || undefined,
      sortField: options?.sortField,
      sortOrder: options?.sortOrder,
      filters: options?.filters,
    });
    remote = ((res.data?.records || []) as Record<string, unknown>[])
      .map(mapInspectionRecord)
      .filter((r): r is InspectionListRow => r != null);
    remoteTotal = Number(res.data?.total || 0);
  } catch {
    remote = [];
  }

  // 后端全量筛选/排序已合并 biz_local，直接采用接口结果
  if (serverQuery) {
    return { records: remote, total: remoteTotal };
  }

  const localAll = getLocalBizRows<Record<string, unknown>>(INSPECTION_BIZ)
    .map(mapInspectionRecord)
    .filter((r): r is InspectionListRow => r != null);
  const local = keyword
    ? localAll.filter((row) => JSON.stringify(row).toLowerCase().includes(keyword.toLowerCase()))
    : localAll;

  const idEq = (a: { id?: number | string }, b: { id?: number | string }) =>
    a.id != null && b.id != null && String(a.id) === String(b.id);

  const records =
    pageNo === 1
      ? mergeLocalRemoteRows(local, remote)
      : remote.map((r) => local.find((l) => idEq(l, r)) || r);

  const total = remoteTotal + local.filter((l) => !remote.some((r) => idEq(l, r))).length;
  return { records, total };
}

/** 并发只打一套，避免 StrictMode/连点重复 */
const pickTopSelectableInflight = new Map<string, Promise<PickTopSelectableRow[]>>();

function mapToPickTopSelectableRow(row: Record<string, unknown>): PickTopSelectableRow | null {
  const code = String(row.entryCode || '').trim() || String(row.code || '').trim();
  if (!code) return null;
  const images = normalizeBizImages(row.images ?? row.photos ?? row.inspectionPhotos)
    .filter((u) => u && !/^data:/i.test(u))
    .slice(0, 9);
  return {
    key: code,
    entryCode: code,
    images,
    weighDate: String(row.weighDate || ''),
    vehicleModel: String(row.vehicleModel || ''),
    supplier: String(row.supplier || ''),
    submitter: String(row.submitter || ''),
    submitTime: String(row.submitTime || ''),
    updateTime: String(row.updateTime || ''),
  };
}

/**
 * 挑顶选号：只打一次 `/biz-local/selectable/pick-top`
 *（服务端合并过磅/入库/查验、按入场编号去重、排除已挑顶）。
 */
export async function loadPickTopSelectableRows(options?: {
  keepEntryCode?: string;
  keyword?: string;
  /** @deprecated 保留兼容 */
  maxPages?: number;
  /** @deprecated 本库选号不再按天数裁剪 */
  recentDays?: number;
  force?: boolean;
}): Promise<PickTopSelectableRow[]> {
  const keep = String(options?.keepEntryCode || '').trim();
  const keyword = String(options?.keyword || '').trim();
  const cacheKey = `${keep}|${keyword}`;
  const hit = pickTopSelectableInflight.get(cacheKey);
  if (hit) return hit;

  const run = loadPickTopSelectableRowsUncached({
    keepEntryCode: keep || undefined,
    keyword: keyword || undefined,
  }).finally(() => {
    if (pickTopSelectableInflight.get(cacheKey) === run) {
      pickTopSelectableInflight.delete(cacheKey);
    }
  });
  pickTopSelectableInflight.set(cacheKey, run);
  return run;
}

async function loadPickTopSelectableRowsUncached(options?: {
  keepEntryCode?: string;
  keyword?: string;
}): Promise<PickTopSelectableRow[]> {
  const map = new Map<string, PickTopSelectableRow>();
  const upsert = (row: Record<string, unknown>) => {
    const mapped = mapToPickTopSelectableRow(row);
    if (!mapped) return;
    const prev = map.get(mapped.entryCode);
    if (!prev) {
      map.set(mapped.entryCode, mapped);
      return;
    }
    const preferIncoming =
      selectableTimeMs(row) >= selectableTimeMs(prev as unknown as Record<string, unknown>);
    const imgs = [...(prev.images || []), ...(mapped.images || [])]
      .filter(Boolean)
      .slice(0, 9);
    map.set(mapped.entryCode, {
      ...(preferIncoming ? { ...prev, ...mapped } : prev),
      images: imgs.length ? imgs : prev.images,
    });
  };

  // 本机兜底（离线/未落库）
  getLocalBizRows<Record<string, unknown>>(INSPECTION_BIZ).forEach(upsert);
  getLocalBizRows<Record<string, unknown>>(WEIGHING_BIZ).forEach(upsert);
  getLocalBizRows<Record<string, unknown>>(SCRAP_BIZ).forEach(upsert);

  try {
    const { getPickTopSelectableRows } = await import('@/api/bizLocal');
    const res = await getPickTopSelectableRows<Record<string, unknown>>({
      keepEntryCode: options?.keepEntryCode,
      keyword: options?.keyword,
      silent: true,
      timeout: 20000,
    });
    // 服务端已去重并排除已挑顶；同号用 upsert 合并（补图/更新时间），本机未落库号保留
    (res.data || []).forEach(upsert);
  } catch {
    // 仅本机
  }

  return Array.from(map.values()).sort((a, b) =>
    compareSelectableNewestFirst(
      a as unknown as Record<string, unknown>,
      b as unknown as Record<string, unknown>,
    ),
  );
}
