import { calcSettlementTotalPrice } from '@/utils/settlementTotalPrice';
import {
  flushBizLocalServerSync,
  formatBizDateTime,
  getLocalBizRows,
  upsertLocalBizRow,
} from '@/utils/localBizStore';

export type H5SettlementPickRow = {
  id: number;
  dataId?: string;
  settlementStatus?: string;
  code?: string;
  weighDate?: string;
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
  kgDiff?: number | string;
  deductNetWeight?: number | string;
  deductBattery?: number | string;
  goodCondition?: number | string;
  deductTwoBox?: number | string;
  deductBreadBox?: number | string;
  deductIronRing?: number | string;
  deductDiesel?: number | string;
  selfDelivery?: number | string;
  deductSmallParts?: number | string;
  unitPrice?: number | string | null;
  totalPrice?: number | string | null;
  remark?: string;
  [key: string]: unknown;
};

export type H5PaymentDetailItem = {
  key: number;
  serialNo: number;
  settlementId?: string;
  settlementDataId?: string;
  vehicleVin: string;
  overweightDate: string;
  plateNo: string;
  vehicleType: string;
  vehicleModel: string;
  supplier: string;
  salesman: string;
  returnLocation: string;
  tonnage: string;
  iron: string;
  aluminum: string;
  ternary: string;
  battery: string;
  kgDiff: string;
  deductNetWeight: string;
  deductBattery: string;
  goodCondition: string;
  deductTwoBox: string;
  deductBreadBox: string;
  deductIronRing: string;
  deductDiesel: string;
  selfDelivery: string;
  deductSmallParts: string;
  unitPrice: string;
  totalPrice: string;
  remark: string;
};

export function isSettlementSettled(status: unknown) {
  const s = String(status ?? '').trim();
  return s === 'settled' || s === '已结账' || s === '1';
}

export function hasSettlementUnitPrice(row: { unitPrice?: unknown }) {
  if (row.unitPrice == null || row.unitPrice === '') return false;
  const n = Number(String(row.unitPrice).replace(/,/g, '').trim());
  return Number.isFinite(n);
}

function str(v: unknown) {
  return v == null ? '' : String(v);
}

function toNumber(v: unknown) {
  const n = Number(String(v ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : 0;
}

/** 金额转人民币大写（与 PC 付款申请一致） */
export function amountToChinese(amount: number): string {
  if (!Number.isFinite(amount) || amount === 0) return '人民币零元整';
  const digits = ['零', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖'];
  const units = ['', '拾', '佰', '仟'];
  const bigUnits = ['', '万', '亿'];
  const neg = amount < 0;
  const abs = Math.abs(amount);
  const yuan = Math.floor(abs + 1e-8);
  const fen = Math.round((abs - yuan) * 100);

  const section = (n: number) => {
    let s = '';
    let zero = false;
    for (let i = 0; i < 4 && n > 0; i++) {
      const d = n % 10;
      if (d === 0) {
        if (!zero && s) {
          s = digits[0] + s;
          zero = true;
        }
      } else {
        s = digits[d] + units[i] + s;
        zero = false;
      }
      n = Math.floor(n / 10);
    }
    return s.replace(/零+$/, '');
  };

  let intPart = '';
  let rest = yuan;
  let bi = 0;
  while (rest > 0) {
    const seg = rest % 10000;
    if (seg === 0) {
      if (intPart && !intPart.startsWith(digits[0])) intPart = digits[0] + intPart;
    } else {
      intPart = section(seg) + bigUnits[bi] + intPart;
    }
    rest = Math.floor(rest / 10000);
    bi++;
  }
  intPart = intPart.replace(/零+/g, '零').replace(/零+$/, '') || '零';

  let out = `人民币${intPart}元`;
  if (fen === 0) {
    out += '整';
  } else {
    const jiao = Math.floor(fen / 10);
    const f = fen % 10;
    if (jiao > 0) out += `${digits[jiao]}角`;
    else if (f > 0) out += '零';
    if (f > 0) out += `${digits[f]}分`;
  }
  return neg ? `负${out}` : out;
}

export function summarizePaymentDetails(items: H5PaymentDetailItem[]) {
  const filled = items.filter(
    (d) =>
      d.vehicleVin ||
      d.plateNo ||
      (d.totalPrice != null && d.totalPrice !== '') ||
      (d.unitPrice != null && d.unitPrice !== ''),
  );
  const totalAmount = filled.reduce((sum, d) => sum + toNumber(d.totalPrice), 0);
  const totalTonnage = filled.reduce((sum, d) => sum + toNumber(d.tonnage), 0);
  const amountStr =
    filled.length === 0
      ? ''
      : Number.isInteger(totalAmount)
        ? String(totalAmount)
        : totalAmount.toFixed(2);
  return {
    totalAmount: amountStr,
    totalAmountCapital: amountStr !== '' ? amountToChinese(totalAmount) : '',
    vehicleCount: filled.length,
    totalTonnage:
      filled.length === 0
        ? ''
        : Number.isInteger(totalTonnage)
          ? String(totalTonnage)
          : totalTonnage.toFixed(2),
  };
}

export function settlementRowToPaymentDetail(
  row: H5SettlementPickRow,
  serialNo: number,
): H5PaymentDetailItem {
  const recalcedTotal =
    row.unitPrice == null || row.unitPrice === ''
      ? row.totalPrice
      : calcSettlementTotalPrice(row);
  return {
    key: Date.now() + serialNo,
    serialNo,
    settlementId: row.id != null ? String(row.id) : undefined,
    settlementDataId: row.dataId != null ? String(row.dataId) : undefined,
    vehicleVin: str(row.code),
    overweightDate: str(row.weighDate),
    plateNo: str(row.plateNumber),
    vehicleType: str(row.vehicleType),
    vehicleModel: str(row.vehicleModel),
    supplier: str(row.supplier),
    salesman: str(row.salesperson),
    returnLocation: str(row.returnLocation),
    tonnage: str(row.tonnage),
    iron: str(row.iron),
    aluminum: str(row.aluminum),
    ternary: str(row.ternary),
    battery: str(row.battery),
    kgDiff: str(row.kgDiff),
    deductNetWeight: str(row.deductNetWeight),
    deductBattery: str(row.deductBattery),
    goodCondition: str(row.goodCondition),
    deductTwoBox: str(row.deductTwoBox),
    deductBreadBox: str(row.deductBreadBox),
    deductIronRing: str(row.deductIronRing),
    deductDiesel: str(row.deductDiesel),
    selfDelivery: str(row.selfDelivery),
    deductSmallParts: str(row.deductSmallParts),
    unitPrice: str(row.unitPrice),
    totalPrice: str(recalcedTotal ?? ''),
    remark: str(row.remark),
  };
}

/** 提交付款申请后：本机散户结账同步标为已结账 */
export async function markLocalSettlementsSettled(details: H5PaymentDetailItem[]) {
  const ids = new Set(details.map((d) => str(d.settlementId)).filter(Boolean));
  const dataIds = new Set(details.map((d) => str(d.settlementDataId)).filter(Boolean));
  const codes = new Set(details.map((d) => str(d.vehicleVin)).filter(Boolean));
  if (!ids.size && !dataIds.size && !codes.size) return;

  const now = formatBizDateTime();
  const rows = getLocalBizRows<{
    id: number;
    dataId?: string;
    code?: string;
    settlementStatus?: string;
  }>('settlement');
  const touched: typeof rows = [];
  for (const row of rows) {
    const hit =
      ids.has(String(row.id)) ||
      (row.dataId != null && dataIds.has(String(row.dataId))) ||
      (row.code != null && codes.has(String(row.code).trim()));
    if (!hit) continue;
    if (isSettlementSettled(row.settlementStatus)) continue;
    const next = {
      ...row,
      settlementStatus: 'settled',
      updateTime: now,
    };
    upsertLocalBizRow('settlement', next);
    touched.push(next);
  }
  if (touched.length) {
    await flushBizLocalServerSync('settlement', touched);
  }
}
