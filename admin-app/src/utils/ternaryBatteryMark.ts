/**
 * 业务结账「三元 / 电瓶」标记：与简道云历史数据一致，统一存 √ / ×。
 * 兼容过磅查验的「是 / 否」及误存数字 0 / NaN（Number('×') 的脏数据）。
 */
export function normalizeTernaryBatteryMark(val: unknown): string {
  if (val == null || val === '') return '';
  if (typeof val === 'number') {
    if (Number.isNaN(val) || !Number.isFinite(val) || val === 0) return '';
    if (val === 1) return '√';
    return '';
  }
  const s = String(val).trim();
  if (
    !s ||
    s === 'NaN' ||
    s === 'undefined' ||
    s === 'null' ||
    s === '0' ||
    s === '0.0' ||
    s === '0.00'
  ) {
    return '';
  }
  if (s === '是' || s === '√' || s === '✓' || s === '✔' || s === 'true' || s === '1') return '√';
  if (
    s === '否' ||
    s === '×' ||
    s === '✕' ||
    s === '✖' ||
    s === 'ｘ' || // 全角 x
    s === 'x' ||
    s === 'X' ||
    s === 'false'
  ) {
    return '×';
  }
  return '';
}

/** 列表/导出展示：空则空白，否则 √ 或 × */
export function formatTernaryBatteryMark(val: unknown): string {
  return normalizeTernaryBatteryMark(val);
}

export const TERNARY_BATTERY_OPTIONS = [
  { label: '√', value: '√' },
  { label: '×', value: '×' },
];
