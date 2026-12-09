/** 业务结账总价核算（收车 / 议价共用） */

function numOr0(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

/**
 * 截断为整数元：先消除二进制浮点噪声，再按业务规则截断（不四舍五入）。
 * 典型坑：1.15×2700 → 3104.9999999999995，直接 Math.trunc 会少 1 元。
 */
function truncYuan(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.trunc(Number(value.toFixed(8)));
}

/**
 * 总价 = trunc(单价×(吨位+扣净重+公斤差) + 扣电瓶+车况较好+扣铁圈+扣柴油+扣小件+自送)
 * 不保留小数、不四舍五入（截断）；截断前消除浮点误差，避免少 1 元
 */
export function calcSettlementTotalPrice(row: object): number {
  const r = row as Record<string, unknown>;
  const unitPrice = numOr0(r.unitPrice);
  const weight = numOr0(r.tonnage) + numOr0(r.deductNetWeight) + numOr0(r.kgDiff);
  const extras =
    numOr0(r.deductBattery) +
    numOr0(r.goodCondition) +
    numOr0(r.deductIronRing) +
    numOr0(r.deductDiesel) +
    numOr0(r.deductSmallParts) +
    numOr0(r.selfDelivery);
  return truncYuan(unitPrice * weight + extras);
}

/** 影响总价核算的字段 */
export const TOTAL_PRICE_FACTOR_KEYS = new Set([
  'unitPrice',
  'tonnage',
  'deductNetWeight',
  'kgDiff',
  'deductBattery',
  'goodCondition',
  'deductIronRing',
  'deductDiesel',
  'deductSmallParts',
  'selfDelivery',
]);
