import { getJdyBusinessData } from '@/api/jdy';
import { appendBizDataLog } from '@/api/bizRecordMeta';
import { bizRecordKey } from '@/components/BizFormMetaFooter';
import { getStoredUser } from '@/config/apps';
import {
  formatBizDateTime,
  getLocalBizRows,
  upsertLocalBizRow,
} from '@/utils/localBizStore';

export type SettlementCascadeSource = 'weighing-inspection' | 'receipt' | 'supplier';

/** 允许同步到结账的主数据字段（不含金额/扣款） */
export const SETTLEMENT_MASTER_FIELDS = [
  'supplier',
  'plateNumber',
  'weighDate',
  'returnDate',
  'tonnage',
  'vehicleType',
  'vehicleModel',
  'returnLocation',
] as const;

export type SettlementMasterField = (typeof SETTLEMENT_MASTER_FIELDS)[number];

export type SettlementMasterPatch = Partial<Record<SettlementMasterField, string | number>>;

export interface SettlementRow {
  id: number;
  dataId?: string;
  code?: string;
  plateNumber?: string;
  supplier?: string;
  weighDate?: string;
  returnDate?: string;
  tonnage?: number | string;
  vehicleType?: string;
  vehicleModel?: string;
  returnLocation?: string;
  updateTime?: string;
  [key: string]: unknown;
}

export interface FieldChange {
  field: SettlementMasterField;
  label: string;
  from: string;
  to: string;
}

export interface SettlementCascadePreview {
  id: number;
  dataId?: string;
  code: string;
  plateNumber: string;
  row: SettlementRow;
  changes: FieldChange[];
}

const FIELD_LABELS: Record<SettlementMasterField, string> = {
  supplier: '供应商',
  plateNumber: '车牌号',
  weighDate: '过磅日期',
  returnDate: '回车日期',
  tonnage: '吨位',
  vehicleType: '车辆类型',
  vehicleModel: '车辆型号',
  returnLocation: '回车地',
};

function norm(v: unknown): string {
  if (v == null) return '';
  return String(v).trim();
}

function hasValue(v: unknown): boolean {
  if (v == null) return false;
  if (typeof v === 'number') return Number.isFinite(v);
  return String(v).trim() !== '';
}

function displayValue(v: unknown): string {
  if (v == null || v === '') return '（空）';
  return String(v);
}

function valuesEqual(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' || typeof b === 'number') {
    const na = Number(a);
    const nb = Number(b);
    if (Number.isFinite(na) && Number.isFinite(nb)) return na === nb;
  }
  return norm(a) === norm(b);
}

/** 有新值才写入，避免源头缺字段把结账已有值清零 */
function pickDefinedPatch(patch: SettlementMasterPatch): SettlementMasterPatch {
  const next: SettlementMasterPatch = {};
  for (const key of SETTLEMENT_MASTER_FIELDS) {
    const val = patch[key];
    if (hasValue(val)) {
      next[key] = typeof val === 'number' ? val : String(val).trim();
    }
  }
  return next;
}

export function buildSettlementMasterPatch(
  source: Record<string, unknown>,
  sourceType: SettlementCascadeSource,
): SettlementMasterPatch {
  if (sourceType === 'weighing-inspection') {
    return pickDefinedPatch({
      supplier: source.supplier as string,
      plateNumber: source.plateNumber as string,
      weighDate: source.weighDate as string,
      returnDate: source.returnDate as string,
      tonnage: source.tonnage as number,
      vehicleType: source.vehicleType as string,
      vehicleModel: source.vehicleModel as string,
      returnLocation: source.returnLocation as string,
    });
  }
  if (sourceType === 'receipt') {
    const datetime = norm(source.datetime);
    return pickDefinedPatch({
      supplier: source.supplierName as string,
      plateNumber: (source.plateNo ?? source.plateNumber) as string,
      returnLocation: source.returnLocation as string,
      weighDate: datetime || undefined,
      returnDate: datetime || undefined,
    });
  }
  // supplier
  return pickDefinedPatch({
    supplier: source.supplierName as string,
  });
}

export interface FindSettlementMatchQuery {
  code?: string;
  plateNumber?: string;
  /** 额外车牌（如收货改牌时的新车牌） */
  plateNumbers?: string[];
  supplierName?: string;
}

export async function findSettlementMatches(
  query: FindSettlementMatchQuery,
): Promise<SettlementRow[]> {
  const codes = [norm(query.code)].filter(Boolean);
  const plates = [
    norm(query.plateNumber),
    ...(query.plateNumbers || []).map(norm),
  ].filter(Boolean);
  const supplierName = norm(query.supplierName);

  if (!codes.length && !plates.length && !supplierName) return [];

  const keyword = codes[0] || plates[0] || supplierName;
  const local = getLocalBizRows<SettlementRow>('settlement');
  let remote: SettlementRow[] = [];
  try {
    const res = await getJdyBusinessData('settlement', {
      pageNo: 1,
      pageSize: 500,
      keyword: keyword || undefined,
    });
    remote = (res.data?.records || []) as unknown as SettlementRow[];
  } catch {
    // 离线时仅用本地
  }

  const byId = new Map<number, SettlementRow>();
  remote.forEach((r) => {
    if (r?.id != null) byId.set(r.id, r);
  });
  // 本地优先覆盖
  local.forEach((r) => {
    if (r?.id != null) byId.set(r.id, r);
  });

  const all = Array.from(byId.values());
  // 优先级：有编号只按编号；否则按车牌；再否则按供应商名（避免同车牌不同编号误同步）
  return all.filter((row) => {
    const rowCode = norm(row.code);
    const rowPlate = norm(row.plateNumber);
    const rowSupplier = norm(row.supplier);
    if (codes.length) {
      return !!rowCode && codes.includes(rowCode);
    }
    if (plates.length) {
      return !!rowPlate && plates.includes(rowPlate);
    }
    if (supplierName) {
      return rowSupplier === supplierName;
    }
    return false;
  });
}

export function previewSettlementCascade(
  matches: SettlementRow[],
  patch: SettlementMasterPatch,
): SettlementCascadePreview[] {
  const clean = pickDefinedPatch(patch);
  if (!Object.keys(clean).length) return [];

  const previews: SettlementCascadePreview[] = [];
  for (const row of matches) {
    const changes: FieldChange[] = [];
    for (const field of SETTLEMENT_MASTER_FIELDS) {
      if (!(field in clean)) continue;
      const to = clean[field];
      const from = row[field];
      if (valuesEqual(from, to)) continue;
      changes.push({
        field,
        label: FIELD_LABELS[field],
        from: displayValue(from),
        to: displayValue(to),
      });
    }
    if (!changes.length) continue;
    previews.push({
      id: row.id,
      dataId: row.dataId,
      code: norm(row.code) || '—',
      plateNumber: norm(row.plateNumber) || '—',
      row,
      changes,
    });
  }
  return previews;
}

export async function applySettlementCascade(
  previews: SettlementCascadePreview[],
  patch: SettlementMasterPatch,
  sourceLabel: string,
): Promise<number> {
  const clean = pickDefinedPatch(patch);
  if (!previews.length || !Object.keys(clean).length) return 0;

  const operator = getStoredUser().nickname || getStoredUser().username || '系统';
  const now = formatBizDateTime();
  let updated = 0;

  for (const item of previews) {
    const next: SettlementRow = {
      ...item.row,
      ...clean,
      // patch 允许 number；行内主数据字段统一落成字符串（吨位除外）
      plateNumber:
        clean.plateNumber != null ? String(clean.plateNumber) : item.row.plateNumber,
      supplier: clean.supplier != null ? String(clean.supplier) : item.row.supplier,
      weighDate: clean.weighDate != null ? String(clean.weighDate) : item.row.weighDate,
      returnDate: clean.returnDate != null ? String(clean.returnDate) : item.row.returnDate,
      vehicleType:
        clean.vehicleType != null ? String(clean.vehicleType) : item.row.vehicleType,
      vehicleModel:
        clean.vehicleModel != null ? String(clean.vehicleModel) : item.row.vehicleModel,
      returnLocation:
        clean.returnLocation != null ? String(clean.returnLocation) : item.row.returnLocation,
      tonnage: clean.tonnage != null ? clean.tonnage : item.row.tonnage,
      updateTime: now,
    };
    upsertLocalBizRow<SettlementRow>('settlement', next);
    updated += 1;

    const recordKey = bizRecordKey(next);
    if (!recordKey) continue;
    const summary = item.changes
      .map((c) => `${c.label}: ${c.from} → ${c.to}`)
      .join('；');
    try {
      await appendBizDataLog('settlement', recordKey, {
        action: '级联同步',
        summary: `由${sourceLabel}同步主数据：${summary}`,
        operatorName: operator,
      });
    } catch {
      // 日志失败不阻断
    }
  }
  return updated;
}

/**
 * 过磅查验：有编号按编号匹配；否则按车牌。
 * 同时带上新旧编号/车牌，避免改号后漏更。
 */
export function matchQueryFromWeighing(
  before: { code?: string; plateNumber?: string },
  after: { code?: string; plateNumber?: string },
): FindSettlementMatchQuery {
  const code = norm(before.code) || norm(after.code);
  const plates = [norm(before.plateNumber), norm(after.plateNumber)].filter(Boolean);
  return {
    code: code || undefined,
    plateNumber: plates[0],
    plateNumbers: plates.slice(1),
  };
}

export function matchQueryFromReceipt(
  before: { plateNo?: string },
  after: { plateNo?: string },
): FindSettlementMatchQuery {
  const plates = [norm(before.plateNo), norm(after.plateNo)].filter(Boolean);
  return {
    plateNumber: plates[0],
    plateNumbers: plates.slice(1),
  };
}
