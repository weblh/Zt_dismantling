/** 表头 / 工具栏共用的字段筛选运算符（对齐简道云常见条件） */

export type FieldFilterOp =
  | 'contains'
  | 'notContains'
  | 'eq'
  | 'ne'
  | 'eqAny'
  | 'neAny'
  | 'between'
  | 'empty'
  | 'notEmpty';

export const FIELD_FILTER_OP_OPTIONS: { value: FieldFilterOp; label: string }[] = [
  { value: 'eq', label: '等于' },
  { value: 'ne', label: '不等于' },
  { value: 'eqAny', label: '等于任意一个' },
  { value: 'neAny', label: '不等于任意一个' },
  { value: 'contains', label: '包含' },
  { value: 'notContains', label: '不包含' },
  { value: 'between', label: '区间' },
  { value: 'empty', label: '为空' },
  { value: 'notEmpty', label: '不为空' },
];

/** 日期列筛选用的精简运算符 */
export const DATE_FIELD_FILTER_OP_OPTIONS: { value: FieldFilterOp; label: string }[] = [
  { value: 'between', label: '介于' },
  { value: 'eq', label: '等于' },
  { value: 'empty', label: '为空' },
  { value: 'notEmpty', label: '不为空' },
];

/** 数值列（吨位/单价等）筛选用的运算符 */
export const NUMBER_FIELD_FILTER_OP_OPTIONS: { value: FieldFilterOp; label: string }[] = [
  { value: 'between', label: '区间' },
  { value: 'eq', label: '等于' },
  { value: 'contains', label: '包含' },
  { value: 'empty', label: '为空' },
  { value: 'notEmpty', label: '不为空' },
];

/** 枚举列（结账情况等）筛选用的运算符：以下拉选择为主 */
export const ENUM_FIELD_FILTER_OP_OPTIONS: { value: FieldFilterOp; label: string }[] = [
  { value: 'eq', label: '等于' },
  { value: 'ne', label: '不等于' },
  { value: 'empty', label: '为空' },
  { value: 'notEmpty', label: '不为空' },
];

export const DEFAULT_FIELD_FILTER_OP: FieldFilterOp = 'contains';
export const DEFAULT_DATE_FIELD_FILTER_OP: FieldFilterOp = 'between';
export const DEFAULT_ENUM_FIELD_FILTER_OP: FieldFilterOp = 'eq';

/** 区间值分隔符：2026-12-01~2026-12-03 或 数值 1.5~3.2 */
export const DATE_RANGE_SEP = '~';

/** 是否像数值业务列（吨位、单价、扣除等） */
export function isNumberColumnKey(key: string): boolean {
  if (!key || /date|time|日期|时间/i.test(key)) return false;
  return (
    /^(tonnage|unitPrice|totalPrice|iron|aluminum|kgDiff|netWeight|tire|price|quantity|qty|amount|weight|count)$/i.test(
      key,
    ) ||
    /^(deduct|goodCondition|selfDelivery)/i.test(key) ||
    /(Price|Weight|Tonnage|Amount|Qty)$/i.test(key)
  );
}

function normalize(value: unknown) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/\s+/g, '');
}

/** 从日期/时间字符串抽出 YYYY-MM-DD，便于「选日期」能命中带时分秒的字段 */
export function extractDateKey(value: unknown): string | null {
  const s = String(value ?? '').trim();
  if (!s) return null;
  const m = s.match(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  if (m) {
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  }
  // 纯 8 位数字日期
  if (/^\d{8}$/.test(s)) {
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  }
  return null;
}

/** 解析区间：`start~end` / `start,end` / `start至end` */
export function parseDateRangeValue(value: string): { start: string; end: string } | null {
  const s = String(value ?? '').trim();
  if (!s) return null;
  const parts = s.split(/\s*[~,，、至到]\s*/).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  const start = extractDateKey(parts[0]);
  const end = extractDateKey(parts[1]);
  if (!start || !end) return null;
  return start <= end ? { start, end } : { start: end, end: start };
}

export function formatDateRangeValue(start: string, end: string): string {
  return `${start}${DATE_RANGE_SEP}${end}`;
}

/** 数值区间：左边大于(gt)、右边小于(lt)；任一侧可空。编码 `1.5~3` / `1.5~` / `~3` */
export function parseNumberRangeValue(
  value: string,
): { gt: number | null; lt: number | null } | null {
  const s = String(value ?? '').trim();
  if (!s || !s.includes(DATE_RANGE_SEP)) return null;
  // 避免把日期区间当成数值区间
  if (parseDateRangeValue(s)) return null;
  const [leftRaw, rightRaw] = s.split(DATE_RANGE_SEP);
  const parseBound = (raw: string | undefined): number | null => {
    const t = String(raw ?? '')
      .trim()
      .replace(/^[><=]+/, '');
    if (!t) return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  };
  const gt = parseBound(leftRaw);
  const lt = parseBound(rightRaw);
  if (gt == null && lt == null) return null;
  return { gt, lt };
}

export function formatNumberRangeValue(gt: number | null, lt: number | null): string {
  const left = gt == null || !Number.isFinite(gt) ? '' : String(gt);
  const right = lt == null || !Number.isFinite(lt) ? '' : String(lt);
  if (!left && !right) return '';
  return `${left}${DATE_RANGE_SEP}${right}`;
}

function toFiniteNumber(raw: unknown): number | null {
  if (raw == null || raw === '') return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const n = Number(String(raw).trim().replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

/** 数值区间：value > gt 且 value < lt（与「大于 / 小于」文案一致） */
export function numberInRange(
  raw: unknown,
  range: { gt: number | null; lt: number | null },
): boolean {
  const n = toFiniteNumber(raw);
  if (n == null) return false;
  if (range.gt != null && !(n > range.gt)) return false;
  if (range.lt != null && !(n < range.lt)) return false;
  return true;
}

function dateInRange(raw: unknown, range: { start: string; end: string }): boolean {
  const rawDate = extractDateKey(raw);
  if (!rawDate) return false;
  return rawDate >= range.start && rawDate <= range.end;
}

function dateKeysCompatible(raw: unknown, keyword: string): boolean {
  const range = parseDateRangeValue(keyword);
  if (range) return dateInRange(raw, range);
  const rawDate = extractDateKey(raw);
  const needleDate = extractDateKey(keyword);
  if (rawDate && needleDate) return rawDate === needleDate;
  if (rawDate && keyword.trim()) {
    const n = normalize(keyword);
    return rawDate.includes(n) || normalize(rawDate).includes(n);
  }
  return false;
}

function isBlank(raw: unknown) {
  return raw == null || String(raw).trim() === '';
}

function splitAnyValues(value: string): string[] {
  return value
    .split(/[,，;\n\r]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function resolveDisplay(raw: unknown, labelMap?: Record<string, string>) {
  const rawStr = String(raw ?? '');
  if (labelMap && labelMap[rawStr] != null) return String(labelMap[rawStr]);
  return rawStr;
}

/** 单字段条件匹配 */
export function matchFieldFilter(
  raw: unknown,
  op: FieldFilterOp,
  keyword: string,
  labelMap?: Record<string, string>,
): boolean {
  if (op === 'empty') return isBlank(raw);
  if (op === 'notEmpty') return !isBlank(raw);

  const needle = keyword.trim();
  if (!needle) return true;

  // 日期区间（闭区间）
  const dateRange = parseDateRangeValue(needle);
  if (dateRange && (op === 'between' || op === 'contains' || op === 'eq')) {
    return dateInRange(raw, dateRange) || dateInRange(resolveDisplay(raw, labelMap), dateRange);
  }
  // 数值区间（大于 / 小于）
  const numRange = parseNumberRangeValue(needle);
  if (numRange && (op === 'between' || op === 'contains')) {
    return numberInRange(raw, numRange);
  }
  if (op === 'between') {
    // 单日也当作区间 [d,d]
    const one = extractDateKey(needle);
    if (one) return dateInRange(raw, { start: one, end: one });
    const n = toFiniteNumber(needle);
    if (n != null) return toFiniteNumber(raw) === n;
    return false;
  }

  const rawStr = String(raw ?? '');
  const display = resolveDisplay(raw, labelMap);
  const rawN = normalize(rawStr);
  const displayN = normalize(display);
  const needleN = normalize(needle);

  const equalsOne = (token: string) => {
    const t = normalize(token);
    if (!t) return false;
    if (dateKeysCompatible(raw, token) || dateKeysCompatible(display, token)) return true;
    if (labelMap) {
      const byLabel = Object.entries(labelMap).find(([, label]) => normalize(label) === t)?.[0];
      if (byLabel != null) {
        return rawN === normalize(byLabel) || displayN === t;
      }
      const byValue = Object.keys(labelMap).find((k) => normalize(k) === t);
      if (byValue != null) {
        return rawN === normalize(byValue) || displayN === normalize(labelMap[byValue] || '');
      }
    }
    return rawN === t || displayN === t;
  };

  const containsOne = (token: string) => {
    const t = normalize(token);
    if (!t) return false;
    if (dateKeysCompatible(raw, token) || dateKeysCompatible(display, token)) return true;
    // 结账枚举：有 labelMap 时走精确匹配，避免 unsettled 被 settled 子串误伤
    if (labelMap && (labelMap[rawStr] != null || Object.keys(labelMap).some((k) => normalize(k) === t))) {
      return equalsOne(token);
    }
    if (labelMap) {
      const rowLabel = labelMap[rawStr];
      if (rowLabel && normalize(rowLabel).includes(t)) return true;
    }
    return rawN.includes(t) || displayN.includes(t);
  };

  switch (op) {
    case 'eq':
      return equalsOne(needle);
    case 'ne':
      return !equalsOne(needle);
    case 'eqAny':
      return splitAnyValues(needle).some(equalsOne);
    case 'neAny':
      return !splitAnyValues(needle).some(equalsOne);
    case 'contains':
      return containsOne(needle);
    case 'notContains':
      return !containsOne(needle);
    default:
      return containsOne(needle);
  }
}

export type ActiveFieldFilter = {
  field: string;
  op: FieldFilterOp;
  value: string;
};

/**
 * 汇总当前生效的分字段筛选（多条件 AND）。
 * 键来源：勾选字段 ∪ 有值的字段 ∪ 有运算符的字段，避免表头多列筛选互相覆盖丢失。
 */
export function buildActiveFieldFilters(
  selectedFields: string[] = [],
  fieldValues: Record<string, string> = {},
  fieldOps: Record<string, FieldFilterOp> = {},
): ActiveFieldFilter[] {
  const keys = new Set<string>([
    ...selectedFields,
    ...Object.keys(fieldValues),
    ...Object.keys(fieldOps),
  ]);
  const active: ActiveFieldFilter[] = [];
  keys.forEach((field) => {
    if (!field) return;
    let op = fieldOps[field] || DEFAULT_FIELD_FILTER_OP;
    const value = (fieldValues[field] || '').trim();
    // 日期区间未显式设 op 时按「介于」
    if (
      value &&
      parseDateRangeValue(value) &&
      (op === DEFAULT_FIELD_FILTER_OP || op === 'eq' || op === 'between')
    ) {
      op = 'between';
    }
    // 结账情况枚举：默认等于（未结账/已结账）
    if (
      field === 'settlementStatus' &&
      value &&
      (op === DEFAULT_FIELD_FILTER_OP || op === 'contains') &&
      !fieldOps[field]
    ) {
      op = 'eq';
    }
    if (op === 'empty' || op === 'notEmpty' || value.length > 0) {
      active.push({ field, op, value });
    }
  });
  return active;
}

/**
 * 分字段条件筛选：各字段同时满足（AND）；空值条件在 empty/notEmpty 外忽略。
 */
export function filterRowsByFieldConditions<T extends object>(
  rows: T[],
  fieldValues: Record<string, string>,
  fieldOps: Record<string, FieldFilterOp> = {},
  selectedFields: string[] = [],
  valueLabels?: Record<string, Record<string, string>>,
): T[] {
  const active = buildActiveFieldFilters(selectedFields, fieldValues, fieldOps);
  if (!active.length) return rows;

  return rows.filter((row) => {
    const record = row as Record<string, unknown>;
    return active.every(({ field, op, value }) =>
      matchFieldFilter(record[field], op, value, valueLabels?.[field]),
    );
  });
}
