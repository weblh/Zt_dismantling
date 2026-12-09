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
import { normalizeTernaryBatteryMark } from '@/utils/ternaryBatteryMark';

export interface WeighingForSettlement {
  id?: number | string;
  dataId?: string;
  code?: string;
  weighDate?: string;
  returnDate?: string;
  plateNumber?: string;
  vehicleType?: string;
  vehicleModel?: string;
  supplier?: string;
  salesperson?: string;
  returnLocation?: string;
  tonnage?: number | string;
  iron?: number | string;
  aluminum?: number | string;
  ternary?: number | string;
  battery?: number | string;
  remark?: string;
  submitter?: string;
}

function norm(v: unknown): string {
  if (v == null) return '';
  return String(v).trim();
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** 按入场编号查找是否已有散户结账（本地 + 镜像） */
async function settlementExistsByCode(code: string): Promise<boolean> {
  const target = norm(code);
  if (!target) return false;

  const local = getLocalBizRows<{ code?: string }>('settlement');
  if (local.some((r) => norm(r.code) === target)) return true;

  try {
    const res = await getJdyBusinessData('settlement', {
      pageNo: 1,
      pageSize: 50,
      keyword: target,
    });
    const remote = (res.data?.records || []) as Array<{ code?: string }>;
    return remote.some((r) => norm(r.code) === target);
  } catch {
    return false;
  }
}

/**
 * 过磅查验「新建」保存后：若尚无同编号结账单，自动写入散户业务结账（未结账）。
 * 无编号则跳过；失败仅返回 false，不回滚过磅。
 */
export async function ensureSettlementFromWeighing(
  weighing: WeighingForSettlement,
): Promise<{ created: boolean; reason?: string }> {
  const code = norm(weighing.code);
  if (!code) {
    return { created: false, reason: 'no-code' };
  }

  if (await settlementExistsByCode(code)) {
    return { created: false, reason: 'exists' };
  }

  const operator = getStoredUser().nickname || getStoredUser().username || '系统';
  const now = formatBizDateTime();
  const weighingSourceId = weighing.dataId
    ? String(weighing.dataId)
    : weighing.id != null
      ? String(weighing.id)
      : '';
  // 过磅日期优先用查验单；缺失时回退今天，避免汇总/筛选丢数
  const weighDateRaw = norm(weighing.weighDate);
  const weighDate =
    weighDateRaw.match(/^\d{4}-\d{2}-\d{2}/)?.[0] || now.slice(0, 10);
  const returnDateRaw = norm(weighing.returnDate);
  const returnDate =
    returnDateRaw.match(/^\d{4}-\d{2}-\d{2}/)?.[0] || returnDateRaw || weighDate;

  const row = addLocalBizRow<{
    id: number;
    settlementStatus: string;
    code: string;
    returnDate: string;
    weighDate: string;
    plateNumber: string;
    vehicleType: string;
    vehicleModel: string;
    supplier: string;
    salesperson: string;
    returnLocation: string;
    tonnage: number;
    iron: number;
    aluminum: number;
    ternary: string;
    battery: string;
    kgDiff: number;
    deductNetWeight: number;
    deductBattery: number;
    goodCondition: number;
    deductTwoBox: number;
    deductBreadBox: number;
    deductIronRing: number;
    deductDiesel: number;
    selfDelivery: number;
    deductSmallParts: number;
    /** 未划价前为空，勿默认 0 */
    unitPrice: number | string | null;
    totalPrice: number | string | null;
    remark: string;
    submitter: string;
    submitTime: string;
    updateTime: string;
    weighingSourceId: string;
  }>('settlement', {
    settlementStatus: 'unsettled',
    code,
    returnDate,
    weighDate,
    plateNumber: norm(weighing.plateNumber),
    vehicleType: norm(weighing.vehicleType),
    vehicleModel: norm(weighing.vehicleModel),
    supplier: norm(weighing.supplier),
    salesperson: norm(weighing.salesperson),
    returnLocation: norm(weighing.returnLocation),
    tonnage: num(weighing.tonnage),
    iron: num(weighing.iron),
    aluminum: num(weighing.aluminum),
    ternary: normalizeTernaryBatteryMark(weighing.ternary),
    battery: normalizeTernaryBatteryMark(weighing.battery),
    kgDiff: 0,
    deductNetWeight: 0,
    deductBattery: 0,
    goodCondition: 0,
    deductTwoBox: 0,
    deductBreadBox: 0,
    deductIronRing: 0,
    deductDiesel: 0,
    selfDelivery: 0,
    deductSmallParts: 0,
    unitPrice: null,
    totalPrice: null,
    remark: norm(weighing.remark),
    submitter: weighing.submitter || operator,
    submitTime: now,
    updateTime: now,
    weighingSourceId,
  });

  const synced = await flushBizLocalServerSync('settlement', [row]);
  const recordKey = bizRecordKey(row);
  if (recordKey) {
    try {
      await appendBizDataLog('settlement', recordKey, {
        action: '自动流转',
        summary: `由过磅查验自动新建（未结账）：编号 ${code}`,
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
