import { getJdyBusinessData } from '@/api/jdy';
import { appendBizDataLog } from '@/api/bizRecordMeta';
import { bizRecordKey } from '@/components/BizFormMetaFooter';
import { getStoredUser } from '@/config/apps';
import {
  flushBizLocalServerSync,
  formatBizDateTime,
  getLocalBizRows,
  upsertLocalBizRow,
} from '@/utils/localBizStore';
import { calcSettlementTotalPrice } from '@/utils/settlementTotalPrice';
import { normalizeTernaryBatteryMark } from '@/utils/ternaryBatteryMark';

export type SettlementCascadeSource = 'weighing-inspection' | 'receipt' | 'supplier';

/** 允许同步到结账的主数据字段（不含划价金额/扣款项） */
export const SETTLEMENT_MASTER_FIELDS = [
  'supplier',
  'salesperson',
  'plateNumber',
  'weighDate',
  'returnDate',
  'tonnage',
  'iron',
  'aluminum',
  'ternary',
  'battery',
  'vehicleType',
  'vehicleModel',
  'returnLocation',
  'remark',
] as const;

export type SettlementMasterField = (typeof SETTLEMENT_MASTER_FIELDS)[number];

export type SettlementMasterPatch = Partial<Record<SettlementMasterField, string | number>>;

export interface SettlementRow {
  id: number;
  dataId?: string;
  code?: string;
  plateNumber?: string;
  supplier?: string;
  salesperson?: string;
  weighDate?: string;
  returnDate?: string;
  tonnage?: number | string;
  iron?: number | string;
  aluminum?: number | string;
  ternary?: number | string;
  battery?: number | string;
  vehicleType?: string;
  vehicleModel?: string;
  returnLocation?: string;
  remark?: string;
  unitPrice?: number | string | null;
  totalPrice?: number | string | null;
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
  salesperson: '业务员',
  plateNumber: '车牌号',
  weighDate: '过磅日期',
  returnDate: '回车日期',
  tonnage: '吨位',
  iron: '铁',
  aluminum: '铝',
  ternary: '三元',
  battery: '电瓶',
  vehicleType: '车辆类型',
  vehicleModel: '车辆型号',
  returnLocation: '回车地',
  remark: '备注',
};

const NUMERIC_MASTER_FIELDS = new Set<SettlementMasterField>(['tonnage', 'iron', 'aluminum']);
const MARK_MASTER_FIELDS = new Set<SettlementMasterField>(['ternary', 'battery']);

function norm(v: unknown): string {
  if (v == null) return '';
  return String(v).trim();
}

function hasValue(v: unknown): boolean {
  if (v == null) return false;
  if (typeof v === 'number') return Number.isFinite(v);
  return String(v).trim() !== '';
}

function displayValue(v: unknown, field?: SettlementMasterField): string {
  if (v == null || v === '') return '（空）';
  if (field && MARK_MASTER_FIELDS.has(field)) {
    return normalizeTernaryBatteryMark(v) || String(v);
  }
  return String(v);
}

function valuesEqual(a: unknown, b: unknown, field?: SettlementMasterField): boolean {
  if (field && MARK_MASTER_FIELDS.has(field)) {
    return normalizeTernaryBatteryMark(a) === normalizeTernaryBatteryMark(b);
  }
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
    if (!hasValue(val)) continue;
    if (MARK_MASTER_FIELDS.has(key)) {
      const mark = normalizeTernaryBatteryMark(val);
      if (mark) next[key] = mark;
      continue;
    }
    if (NUMERIC_MASTER_FIELDS.has(key)) {
      const n = Number(val);
      if (Number.isFinite(n)) next[key] = n;
      continue;
    }
    next[key] = String(val).trim();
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
      salesperson: source.salesperson as string,
      plateNumber: source.plateNumber as string,
      weighDate: source.weighDate as string,
      returnDate: source.returnDate as string,
      tonnage: source.tonnage as number,
      iron: source.iron as number,
      aluminum: source.aluminum as number,
      ternary: normalizeTernaryBatteryMark(source.ternary),
      battery: normalizeTernaryBatteryMark(source.battery),
      vehicleType: source.vehicleType as string,
      vehicleModel: source.vehicleModel as string,
      returnLocation: source.returnLocation as string,
      remark: source.remark as string,
    });
  }
  if (sourceType === 'receipt') {
    const datetime = norm(source.datetime);
    return pickDefinedPatch({
      supplier: source.supplierName as string,
      plateNumber: (source.plateNo ?? source.plateNumber) as string,
      returnLocation: source.returnLocation as string,
      // 收货只同步回车日期；过磅日期以过磅查验为准，避免被收货日覆盖导致差一天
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
      // 后端单页上限 100；级联匹配再靠 keyword + 本地合并兜底
      pageSize: 100,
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
      if (valuesEqual(from, to, field)) continue;
      changes.push({
        field,
        label: FIELD_LABELS[field],
        from: displayValue(from, field),
        to: displayValue(to, field),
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
  const savedRows: SettlementRow[] = [];

  for (const item of previews) {
    const next: SettlementRow = {
      ...item.row,
      ...clean,
      plateNumber:
        clean.plateNumber != null ? String(clean.plateNumber) : item.row.plateNumber,
      supplier: clean.supplier != null ? String(clean.supplier) : item.row.supplier,
      salesperson:
        clean.salesperson != null ? String(clean.salesperson) : item.row.salesperson,
      weighDate: clean.weighDate != null ? String(clean.weighDate) : item.row.weighDate,
      returnDate: clean.returnDate != null ? String(clean.returnDate) : item.row.returnDate,
      vehicleType:
        clean.vehicleType != null ? String(clean.vehicleType) : item.row.vehicleType,
      vehicleModel:
        clean.vehicleModel != null ? String(clean.vehicleModel) : item.row.vehicleModel,
      returnLocation:
        clean.returnLocation != null ? String(clean.returnLocation) : item.row.returnLocation,
      remark: clean.remark != null ? String(clean.remark) : item.row.remark,
      tonnage: clean.tonnage != null ? clean.tonnage : item.row.tonnage,
      iron: clean.iron != null ? clean.iron : item.row.iron,
      aluminum: clean.aluminum != null ? clean.aluminum : item.row.aluminum,
      ternary: clean.ternary != null ? clean.ternary : item.row.ternary,
      battery: clean.battery != null ? clean.battery : item.row.battery,
      updateTime: now,
    };
    // 吨位变了则按现有单价/扣除重算总价；未划价（单价空）保持总价为空，勿把 null 当成 0
    if (clean.tonnage != null) {
      const unitEmpty = next.unitPrice == null || next.unitPrice === '';
      next.totalPrice = unitEmpty ? null : calcSettlementTotalPrice(next);
    }
    const saved = upsertLocalBizRow<SettlementRow>('settlement', next);
    savedRows.push(saved);
    updated += 1;

    const recordKey = bizRecordKey(saved);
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
  if (savedRows.length) {
    await flushBizLocalServerSync('settlement', savedRows);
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
