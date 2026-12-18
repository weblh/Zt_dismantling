import { getJdyBusinessData } from '@/api/jdy';
import { appendBizDataLog } from '@/api/bizRecordMeta';
import { bizRecordKey } from '@/components/BizFormMetaFooter';
import { getStoredUser } from '@/config/apps';
import {
  addLocalBizRow,
  flushBizLocalServerSync,
  formatBizDateTime,
  getLocalBizRows,
} from '@/utils/localBizStore';
import { toBizDateString } from '@/utils/bizDate';

export interface WeighingForScrappedVehicle {
  id?: number | string;
  dataId?: string;
  code?: string;
  negotiation?: string;
  weighDate?: string;
  vehicleType?: string;
  vehicleModel?: string;
  supplier?: string;
  tonnage?: number | string;
  flatten?: string;
  operation?: string;
  bLevel?: string;
  iron?: number | string;
  aluminum?: number | string;
  ternary?: number | string;
  battery?: number | string;
  tire?: number | string;
  remark?: string;
  weighmaster?: string;
  submitter?: string;
}

function norm(v: unknown): string {
  if (v == null) return '';
  return String(v).trim();
}

function num(v: unknown): number | string {
  if (v == null || v === '') return '';
  const n = Number(v);
  return Number.isFinite(n) ? n : '';
}

function yesNoOrEmpty(v: unknown, fallback = ''): string {
  const s = norm(v);
  if (!s) return fallback;
  if (s === '是' || s === '√' || s === '✓' || s === '✔') return '是';
  if (s === '否' || s === '×' || s === '✕' || s === '✖') return '否';
  return s;
}

/** 按入场编号查找是否已有报废车入库（本地 + 镜像） */
async function scrappedExistsByEntryCode(entryCode: string): Promise<boolean> {
  const target = norm(entryCode);
  if (!target) return false;

  const local = getLocalBizRows<{ entryCode?: string }>('scrapped-vehicle');
  if (local.some((r) => norm(r.entryCode) === target)) return true;

  try {
    const res = await getJdyBusinessData('scrapped-vehicle', {
      pageNo: 1,
      pageSize: 50,
      keyword: target,
    });
    const remote = (res.data?.records || []) as Array<{ entryCode?: string }>;
    return remote.some((r) => norm(r.entryCode) === target);
  } catch {
    return false;
  }
}

/**
 * 过磅查验「新建」保存后：若尚无同入场编号入库单，自动写入报废车入库。
 * 无编号则跳过；失败仅返回 false，不回滚过磅。
 */
export async function ensureScrappedVehicleFromWeighing(
  weighing: WeighingForScrappedVehicle,
): Promise<{ created: boolean; reason?: string }> {
  const entryCode = norm(weighing.code);
  if (!entryCode) {
    return { created: false, reason: 'no-code' };
  }

  if (await scrappedExistsByEntryCode(entryCode)) {
    return { created: false, reason: 'exists' };
  }

  const operator = getStoredUser().nickname || getStoredUser().username || '系统';
  const now = formatBizDateTime();
  const weighingSourceId = weighing.dataId
    ? String(weighing.dataId)
    : weighing.id != null
      ? String(weighing.id)
      : '';

  const row = addLocalBizRow<{
    id: number;
    entryCode: string;
    negotiation: string;
    weighDate: string;
    netWeight: number | string;
    supplier: string;
    vehicleType: string;
    vehicleModel: string;
    weighmaster: string;
    flatten: string;
    operation: string;
    bLevel: string;
    iron: number | string;
    aluminum: number | string;
    ternary: number | string;
    battery: number | string;
    tire: number | string;
    remark: string;
    submitter: string;
    submitTime: string;
    updateTime: string;
    weighingSourceId: string;
  }>('scrapped-vehicle', {
    entryCode,
    negotiation: norm(weighing.negotiation) || '议价',
    weighDate: toBizDateString(weighing.weighDate) || norm(weighing.weighDate),
    netWeight: num(weighing.tonnage),
    supplier: norm(weighing.supplier),
    vehicleType: norm(weighing.vehicleType),
    vehicleModel: norm(weighing.vehicleModel),
    weighmaster: norm(weighing.weighmaster),
    flatten: yesNoOrEmpty(weighing.flatten, '否'),
    operation: yesNoOrEmpty(weighing.operation, '否'),
    bLevel: yesNoOrEmpty(weighing.bLevel, '否'),
    iron: num(weighing.iron),
    aluminum: num(weighing.aluminum),
    ternary: yesNoOrEmpty(weighing.ternary),
    battery: yesNoOrEmpty(weighing.battery),
    tire: num(weighing.tire),
    remark: norm(weighing.remark),
    submitter: weighing.submitter || operator,
    submitTime: now,
    updateTime: now,
    weighingSourceId,
  });

  const synced = await flushBizLocalServerSync('scrapped-vehicle', [row]);
  const recordKey = bizRecordKey(row);
  if (recordKey) {
    try {
      await appendBizDataLog('scrapped-vehicle', recordKey, {
        action: '自动流转',
        summary: `由过磅查验自动新建：入场编号 ${entryCode}`,
        operatorName: operator,
      });
    } catch {
      // 日志失败不阻断
    }
  }

  if (!synced) {
    return { created: true, reason: 'local-only' };
  }
  return { created: true };
}
