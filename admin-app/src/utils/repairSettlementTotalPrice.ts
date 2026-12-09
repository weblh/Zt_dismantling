import { getJdyBusinessData } from '@/api/jdy';
import { getBizLocalRows, putBizLocalRows } from '@/api/bizLocal';
import { appendBizDataLog } from '@/api/bizRecordMeta';
import { bizRecordKey } from '@/components/BizFormMetaFooter';
import { getStoredUser } from '@/config/apps';
import { formatBizDateTime, setLocalBizRows } from '@/utils/localBizStore';
import { calcSettlementTotalPrice } from '@/utils/settlementTotalPrice';

/** 浏览器侧只跑一次：打开结账或付款申请页即可触发 */
export const TOTAL_PRICE_FP_REPAIR_FLAG = 'biz.totalPrice.fpRepair.v1';

type AnyRow = {
  id?: number | string;
  dataId?: string;
  unitPrice?: unknown;
  totalPrice?: unknown;
  details?: unknown;
  totalAmount?: unknown;
  totalAmountCapital?: unknown;
  updateTime?: string;
  [key: string]: unknown;
};

function rowKey(r: AnyRow): string {
  if (r.dataId) return `d:${r.dataId}`;
  if (r.id != null) return `i:${r.id}`;
  return '';
}

/** 仅空视为未划价；0 是有效单价，需参与总价重算 */
function isPriceEmpty(val: unknown): boolean {
  if (val == null || val === '') return true;
  const n = Number(val);
  return !Number.isFinite(n);
}

async function fetchAllBizPages(bizKey: string): Promise<AnyRow[]> {
  // 后端单页上限 100；pageSize 过大时 batch.length < pageSize 会提前结束
  const pageSize = 100;
  let pageNo = 1;
  const all: AnyRow[] = [];
  for (;;) {
    const res = await getJdyBusinessData(bizKey, { pageNo, pageSize });
    const batch = (res.data?.records || []) as AnyRow[];
    all.push(...batch);
    const total = Number(res.data?.total || 0);
    if (batch.length === 0 || all.length >= total || batch.length < pageSize) break;
    pageNo += 1;
    if (pageNo > 500) break;
  }
  return all;
}

function mergeByKey(remote: AnyRow[], local: AnyRow[]): Map<string, AnyRow> {
  const byKey = new Map<string, AnyRow>();
  for (const r of remote) {
    const k = rowKey(r);
    if (k) byKey.set(k, { ...r });
  }
  for (const r of local) {
    const k = rowKey(r);
    if (!k) continue;
    byKey.set(k, { ...byKey.get(k), ...r });
  }
  return byKey;
}

/** 整数元金额转大写（付款合计用） */
function amountToChinese(amount: number): string {
  if (!Number.isFinite(amount)) return '';
  const neg = amount < 0;
  let yuan = Math.trunc(Math.abs(amount));
  if (yuan === 0) return '人民币零元整';
  const digits = ['零', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖'];
  const units = ['', '拾', '佰', '仟'];
  const bigUnits = ['', '万', '亿'];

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
    bi += 1;
  }
  intPart = intPart.replace(/零+/g, '零').replace(/零+$/, '') || '零';
  const out = `人民币${intPart}元整`;
  return neg ? `负${out}` : out;
}

export interface RepairTotalPriceResult {
  settlementScanned: number;
  settlementUpdated: number;
  paymentScanned: number;
  paymentUpdated: number;
}

/**
 * 修复散户结账 / 付款申请中因浮点截断导致的总价少 1 元（及同类偏差），并写数据日志。
 */
export async function repairSettlementTotalPrice(): Promise<RepairTotalPriceResult> {
  const operator = getStoredUser().nickname || getStoredUser().username || '系统';
  const now = formatBizDateTime();

  const [settlementRemote, settlementLocal, paymentRemote, paymentLocal] = await Promise.all([
    fetchAllBizPages('settlement'),
    getBizLocalRows<AnyRow>('settlement')
      .then((r) => r.data || [])
      .catch(() => [] as AnyRow[]),
    fetchAllBizPages('payment-application'),
    getBizLocalRows<AnyRow>('payment-application')
      .then((r) => r.data || [])
      .catch(() => [] as AnyRow[]),
  ]);

  // ---- 散户结账 ----
  const settlementMap = mergeByKey(settlementRemote, settlementLocal);
  const settlementToSave: AnyRow[] = [];
  let settlementScanned = 0;
  let settlementUpdated = 0;

  for (const row of settlementMap.values()) {
    settlementScanned += 1;
    if (isPriceEmpty(row.unitPrice)) continue;
    const nextTotal = calcSettlementTotalPrice(row);
    const prevRaw = row.totalPrice;
    const prevNum = prevRaw == null || prevRaw === '' ? NaN : Number(prevRaw);
    const prevEmpty = !Number.isFinite(prevNum);
    if (!prevEmpty && prevNum === nextTotal) continue;

    settlementToSave.push({
      ...row,
      totalPrice: nextTotal,
      updateTime: now,
    });
    settlementUpdated += 1;
  }

  if (settlementToSave.length) {
    await putBizLocalRows('settlement', settlementToSave);
    const localMap = new Map(
      (settlementLocal.length ? settlementLocal : settlementToSave).map((r) => [rowKey(r), r] as const),
    );
    for (const r of settlementToSave) localMap.set(rowKey(r), r);
    setLocalBizRows('settlement', Array.from(localMap.values()));

    for (const row of settlementToSave) {
      const key = bizRecordKey(row);
      if (!key) continue;
      const prev = settlementMap.get(rowKey(row))?.totalPrice;
      try {
        await appendBizDataLog('settlement', key, {
          action: '数据修复',
          summary: `总价：${prev ?? '空'} → ${row.totalPrice}（修正浮点截断误差）`,
          operatorName: operator,
        });
      } catch {
        // ignore
      }
    }
  }

  // ---- 付款申请明细 ----
  const paymentMap = mergeByKey(paymentRemote, paymentLocal);
  const paymentToSave: AnyRow[] = [];
  let paymentScanned = 0;
  let paymentUpdated = 0;

  for (const row of paymentMap.values()) {
    paymentScanned += 1;
    const details = Array.isArray(row.details) ? [...(row.details as AnyRow[])] : [];
    if (!details.length) continue;

    let changed = false;
    const nextDetails = details.map((d) => {
      if (isPriceEmpty(d.unitPrice)) return d;
      const nextTotal = calcSettlementTotalPrice(d);
      const prevNum = d.totalPrice == null || d.totalPrice === '' ? NaN : Number(d.totalPrice);
      if (Number.isFinite(prevNum) && prevNum === nextTotal) return d;
      changed = true;
      return { ...d, totalPrice: String(nextTotal) };
    });
    if (!changed) continue;

    const filled = nextDetails.filter(
      (d) =>
        d.vehicleVin ||
        d.plateNo ||
        (d.totalPrice != null && d.totalPrice !== '') ||
        (d.unitPrice != null && d.unitPrice !== ''),
    );
    const totalAmount = filled.reduce((sum, d) => sum + (Number(d.totalPrice) || 0), 0);
    // 允许合计为 0（单价为 0 且无扣除的有效结账）
    const amountStr = Number.isFinite(totalAmount)
      ? Number.isInteger(totalAmount)
        ? String(totalAmount)
        : totalAmount.toFixed(2)
      : '';

    paymentToSave.push({
      ...row,
      details: nextDetails,
      totalAmount: amountStr,
      totalAmountCapital: amountStr ? amountToChinese(totalAmount) : '',
      updateTime: now,
    });
    paymentUpdated += 1;
  }

  if (paymentToSave.length) {
    await putBizLocalRows('payment-application', paymentToSave);
    const localMap = new Map(
      (paymentLocal.length ? paymentLocal : paymentToSave).map((r) => [rowKey(r), r] as const),
    );
    for (const r of paymentToSave) localMap.set(rowKey(r), r);
    setLocalBizRows('payment-application', Array.from(localMap.values()));

    for (const row of paymentToSave) {
      const key = bizRecordKey(row);
      if (!key) continue;
      try {
        await appendBizDataLog('payment-application', key, {
          action: '数据修复',
          summary: `明细总价按因子重算，合计：${row.totalAmount || '空'}（修正浮点截断误差）`,
          operatorName: operator,
        });
      } catch {
        // ignore
      }
    }
  }

  return {
    settlementScanned,
    settlementUpdated,
    paymentScanned,
    paymentUpdated,
  };
}
