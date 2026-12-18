import type { Key } from 'react';
import { appMessage as message } from '@/components/AntdAppBridge';
import dayjs from 'dayjs';
import * as XLSX from 'xlsx';

export type ExcelColumn = {
  /** 字段 key，对应行对象属性 */
  key: string;
  /** Excel 表头（导出用；导入时也会匹配） */
  title: string;
  /**
   * 导入时额外可识别的表头别名（如简道云导出的「单价 (RMB/吨含税)」）。
   * 匹配顺序：title / aliases 精确匹配 → 表头以 title/alias 开头。
   */
  aliases?: string[];
  /**
   * 可选列：Excel 没有也不告警（编号可自动生成、提交人/时间系统补齐、仓库等业务可空）。
   */
  optional?: boolean;
  /** 导出时格式化；默认取 row[key] */
  exportValue?: (row: Record<string, unknown>) => string | number | boolean | null | undefined;
  /** 导入时解析单元格 */
  importParse?: (raw: unknown) => unknown;
};

export type ExcelParseResult = {
  rows: Record<string, unknown>[];
  /** 表头成功匹配到的列 key（不论单元格是否为空） */
  matchedKeys: string[];
  /** 必填列中未匹配到表头的 title */
  missingRequiredTitles: string[];
};

export type ImportMode = 'only_add' | 'update' | 'overwrite';

const pad2 = (n: number) => String(n).padStart(2, '0');

/**
 * SheetJS `cellDates: true` 常把 Excel 日历日（如 12/6）落成前一晚 UTC
 *（`2026-12-05T15:59:59.999Z`），用本地 getDate 会少一天。
 * 优先走序列号 parse_date_code；若已是 Date，则 +12h 再取 UTC 年月日对齐 Excel 日历日。
 */
function excelDateToYmd(raw: Date): string {
  const shifted = new Date(raw.getTime() + 12 * 60 * 60 * 1000);
  return `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`;
}

function excelSerialToYmd(serial: number): string | null {
  const parsed = XLSX.SSF.parse_date_code(serial);
  if (!parsed || !parsed.y) return null;
  return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
}

/**
 * 导入单元格 → yyyy-MM-dd。兼容 Excel 序列号 / Date / 2026.12.6 / ISO(含 Z)。
 * ISO 如 `2026-12-05T16:00:00Z` 按本地日历日（上海为 12-06），勿对原串 slice(0,10)。
 */
export function normalizeExcelDateCell(raw: unknown): string {
  if (raw == null || raw === '') return '';
  if (raw instanceof Date) return excelDateToYmd(raw);
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 30000 && raw < 80000) {
    return excelSerialToYmd(raw) || '';
  }
  const s = String(raw).trim();
  if (!s) return '';
  const dotted = s.match(/^(\d{4})[./年](\d{1,2})[./月](\d{1,2})/);
  if (dotted) {
    return `${dotted[1]}-${pad2(Number(dotted[2]))}-${pad2(Number(dotted[3]))}`;
  }
  const d = dayjs(s);
  if (d.isValid()) return d.format('YYYY-MM-DD');
  return s.length >= 10 ? s.slice(0, 10) : s;
}

function cellToString(raw: unknown): string {
  if (raw == null) return '';
  if (raw instanceof Date) {
    return excelDateToYmd(raw);
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Excel 日期序列号（约 2000–2100）
    if (raw > 30000 && raw < 80000) {
      const ymd = excelSerialToYmd(raw);
      if (ymd) return ymd;
    }
    return String(raw);
  }
  return String(raw).trim();
}

/** 是/否、√/×、true/false → boolean；空则 undefined */
export function parseBoolCell(raw: unknown): boolean | undefined {
  if (raw == null || raw === '') return undefined;
  if (typeof raw === 'boolean') return raw;
  const s = String(raw).trim().toLowerCase();
  if (['是', '√', '✓', '✔', 'true', '1', 'y', 'yes', '通过', 'pass'].includes(s)) return true;
  if (['否', '×', '✕', '✖', 'false', '0', 'n', 'no', '不通过', 'fail'].includes(s)) return false;
  return undefined;
}

export function formatBoolCell(val: unknown): string {
  if (val === true || val === '是' || val === '√' || val === '✓' || val === 'pass') return '是';
  if (val === false || val === '否' || val === '×' || val === 'fail') return '否';
  if (val == null || val === '') return '';
  return String(val);
}

function normalizeHeader(h: unknown): string {
  return String(h ?? '')
    .replace(/\s+/g, '')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .trim();
}

/** 数值单元格；空返回 ''，便于后续 Number(x)||0 */
export function parseNumberCell(raw: unknown): number | '' {
  if (raw == null || raw === '') return '';
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const s = String(raw).trim().replace(/,/g, '');
  if (!s) return '';
  const n = Number(s);
  return Number.isFinite(n) ? n : '';
}

/** 在表头行中定位列：精确匹配 title/aliases，否则表头以候选开头（兼容「单价 (RMB/吨含税)」） */
export function findExcelHeaderIndex(normHeaders: string[], col: ExcelColumn): number {
  const candidates = [col.title, ...(col.aliases || [])]
    .map((t) => normalizeHeader(t))
    .filter(Boolean);
  for (const want of candidates) {
    const exact = normHeaders.findIndex((h) => h === want);
    if (exact >= 0) return exact;
  }
  for (const want of candidates) {
    if (want.length < 2) continue;
    const prefix = normHeaders.findIndex(
      (h) => h.startsWith(want) || (want.length >= 4 && h.includes(want)),
    );
    if (prefix >= 0) return prefix;
  }
  return -1;
}

/** 导出当前行到 xlsx 并触发下载 */
export function exportRowsToExcel(
  rows: Record<string, unknown>[],
  columns: ExcelColumn[],
  fileName: string,
) {
  const header = columns.map((c) => c.title);
  const body = rows.map((row) =>
    columns.map((col) => {
      const raw = col.exportValue
        ? col.exportValue(row)
        : (row[col.key] as string | number | boolean | null | undefined);
      if (typeof raw === 'boolean') return formatBoolCell(raw);
      if (raw == null) return '';
      return raw;
    }),
  );
  const sheet = XLSX.utils.aoa_to_sheet([header, ...body]);
  sheet['!cols'] = columns.map((c) => ({ wch: Math.min(36, Math.max(10, c.title.length * 2 + 4)) }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, '数据');
  const safeName = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  XLSX.writeFile(book, safeName);
}

/** 下载仅含表头的模板 */
export function downloadExcelTemplate(columns: ExcelColumn[], fileName: string) {
  exportRowsToExcel([], columns, fileName.includes('模板') ? fileName : `${fileName}-模板`);
}

/** 简道云导出模板常见：首行为 HiddenHeader:_widget_xxx，真正中文表头在下一行 */
function isHiddenOrWidgetHeaderRow(cells: unknown[]): boolean {
  const texts = cells.map((c) => String(c ?? '').trim()).filter(Boolean);
  if (!texts.length) return false;
  return texts.every(
    (t) =>
      /^HiddenHeader:/i.test(t) ||
      /^_widget_/i.test(t) ||
      /^widget_/i.test(t) ||
      /^_widget\d+/i.test(t),
  );
}

/** 在前几行中定位真实表头行（跳过空行 / HiddenHeader） */
export function findExcelHeaderRowIndex(aoa: unknown[][]): number {
  const limit = Math.min(aoa.length, 12);
  for (let i = 0; i < limit; i += 1) {
    const row = aoa[i] || [];
    const texts = row.map((c) => String(c ?? '').trim()).filter(Boolean);
    if (!texts.length) continue;
    if (isHiddenOrWidgetHeaderRow(row)) continue;
    return i;
  }
  return 0;
}

/** 解析 Excel 为表头 + 数据行（自动跳过简道云 HiddenHeader 行） */
export async function parseExcelFile(file: File): Promise<{ headers: string[]; rows: unknown[][] }> {
  const buf = await file.arrayBuffer();
  // 不用 cellDates：日期保留为 Excel 序列号，由 cellToString → parse_date_code 取日历日，避免少一天
  const book = XLSX.read(buf, { type: 'array', cellDates: false });
  const sheetName = book.SheetNames[0];
  if (!sheetName) return { headers: [], rows: [] };
  const sheet = book.Sheets[sheetName];
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: true,
  }) as unknown[][];
  if (!aoa.length) return { headers: [], rows: [] };
  const headerIdx = findExcelHeaderRowIndex(aoa);
  const headers = (aoa[headerIdx] || []).map((h) => String(h ?? '').trim());
  const rows = aoa
    .slice(headerIdx + 1)
    .filter((r) => r.some((c) => c != null && String(c).trim() !== ''));
  return { headers, rows };
}

function buildHeaderIndexMap(headers: string[], columns: ExcelColumn[]) {
  const normHeaders = headers.map(normalizeHeader);
  const usedHeaderIdx = new Set<number>();
  const indexByKey = new Map<string, number>();
  columns.forEach((col) => {
    const idx = findExcelHeaderIndex(normHeaders, col);
    if (idx < 0 || usedHeaderIdx.has(idx)) return;
    usedHeaderIdx.add(idx);
    indexByKey.set(col.key, idx);
  });
  return indexByKey;
}

/** 按列定义把 Excel 行映射为对象（表头匹配 title / aliases，忽略空格与全角括号差异） */
export function mapExcelRowsToObjects(
  headers: string[],
  rows: unknown[][],
  columns: ExcelColumn[],
): Record<string, unknown>[] {
  const indexByKey = buildHeaderIndexMap(headers, columns);
  return rows.map((cells) => {
    const obj: Record<string, unknown> = {};
    columns.forEach((col) => {
      const idx = indexByKey.get(col.key);
      if (idx == null) return;
      const raw = cells[idx];
      if (col.importParse) {
        obj[col.key] = col.importParse(raw);
      } else {
        obj[col.key] = cellToString(raw);
      }
    });
    return obj;
  });
}

/** 解析后哪些列实际匹配到了 Excel 表头（用于预览提示） */
export function resolveMatchedExcelColumns(
  headers: string[],
  columns: ExcelColumn[],
): ExcelColumn[] {
  const indexByKey = buildHeaderIndexMap(headers, columns);
  return columns.filter((col) => indexByKey.has(col.key));
}

export function analyzeExcelParse(
  headers: string[],
  rows: unknown[][],
  columns: ExcelColumn[],
): ExcelParseResult {
  const indexByKey = buildHeaderIndexMap(headers, columns);
  const matchedKeys = columns.filter((c) => indexByKey.has(c.key)).map((c) => c.key);
  const missingRequiredTitles = columns
    .filter((c) => !c.optional && !indexByKey.has(c.key))
    .map((c) => c.title);
  const mapped = rows.map((cells) => {
    const obj: Record<string, unknown> = {};
    columns.forEach((col) => {
      const idx = indexByKey.get(col.key);
      if (idx == null) return;
      const raw = cells[idx];
      if (col.importParse) {
        obj[col.key] = col.importParse(raw);
      } else {
        obj[col.key] = cellToString(raw);
      }
    });
    return obj;
  });
  return { rows: mapped, matchedKeys, missingRequiredTitles };
}

export async function parseExcelToObjects(
  file: File,
  columns: ExcelColumn[],
): Promise<Record<string, unknown>[]> {
  const result = await parseExcelFileDetailed(file, columns);
  return result.rows;
}

export async function parseExcelFileDetailed(
  file: File,
  columns: ExcelColumn[],
): Promise<ExcelParseResult> {
  const { headers, rows } = await parseExcelFile(file);
  return analyzeExcelParse(headers, rows, columns);
}

/**
 * 将导入行合并进已有列表。
 * - only_add: 全部追加（调用方负责补 id）
 * - update: 按 matchKeys 匹配则覆盖字段，否则追加
 * - overwrite: 仅返回导入行（调用方整体替换）
 */
export function mergeImportedRows<T extends Record<string, unknown>>(
  existing: T[],
  imported: Record<string, unknown>[],
  mode: ImportMode,
  matchKeys: string[],
): { next: Record<string, unknown>[]; added: number; updated: number } {
  if (mode === 'overwrite') {
    return { next: imported.map((r) => ({ ...r })), added: imported.length, updated: 0 };
  }

  const next: Record<string, unknown>[] = existing.map((r) => ({ ...r }));
  let added = 0;
  let updated = 0;

  const findIndex = (row: Record<string, unknown>) => {
    if (!matchKeys.length) return -1;
    return next.findIndex((exist) =>
      matchKeys.every((k) => {
        const a = String(exist[k] ?? '').trim();
        const b = String(row[k] ?? '').trim();
        return a !== '' && a === b;
      }),
    );
  };

  imported.forEach((row) => {
    if (mode === 'update') {
      const idx = findIndex(row);
      if (idx >= 0) {
        next[idx] = { ...next[idx], ...row, id: next[idx].id };
        updated += 1;
        return;
      }
    }
    next.unshift({ ...row });
    added += 1;
  });

  return { next, added, updated };
}

/**
 * 列表导出：
 * - 未勾选 / 表头全选当前页：若提供 fetchAllRows 则拉当前筛选全部（跨页），否则导 allRows
 * - 仅勾了当前页的一部分：只导这些勾选行
 * - 跨页勾选导致 selectedRowKeys 多于当前页时，只要当前页是「全选」仍按筛选全量导出
 * @returns 导出条数；无数据返回 0
 */
export async function exportListRows<T>(options: {
  allRows: T[];
  selectedRowKeys: Key[];
  columns: ExcelColumn[];
  fileName: string;
  rowKey?: (row: T) => Key;
  /** 拉取当前筛选的全部数据（服务端分页列表应传入） */
  fetchAllRows?: () => Promise<T[]>;
  /** 列表「共 N 条」，用于全量拉取时对齐条数、避免提前结束 */
  expectedTotal?: number;
}): Promise<number> {
  const {
    allRows,
    selectedRowKeys,
    columns,
    fileName,
    rowKey = (r) => (r as { id?: Key }).id ?? '',
    fetchAllRows,
    expectedTotal,
  } = options;
  let rows = allRows;
  let selectedOnly = false;
  let hideLoading: (() => void) | undefined;
  try {
    const keySet = new Set(selectedRowKeys.map(String));
    const selectedOnPage =
      selectedRowKeys.length > 0
        ? allRows.filter((r) => keySet.has(String(rowKey(r))))
        : [];
    // 当前页被全部勾选（含跨页多选后 selectedRowKeys 多于本页）→ 按筛选全量导
    const selectAllOnPage =
      !!fetchAllRows &&
      allRows.length > 0 &&
      selectedOnPage.length === allRows.length;
    // 只勾了本页一部分 → 仅导勾选；未勾选或本页全选 → 走全量
    const partialSelectionOnPage =
      selectedOnPage.length > 0 && selectedOnPage.length < allRows.length;

    if (partialSelectionOnPage) {
      rows = selectedOnPage;
      selectedOnly = true;
    } else if (fetchAllRows && (selectedRowKeys.length === 0 || selectAllOnPage)) {
      hideLoading = message.loading('正在导出全部筛选数据…', 0);
      rows = await fetchAllRows();
      if (
        expectedTotal != null &&
        Number.isFinite(expectedTotal) &&
        expectedTotal > 0 &&
        rows.length < expectedTotal
      ) {
        message.warning(
          `已导出 ${rows.length} 条，少于列表合计 ${expectedTotal} 条，请重试或缩小筛选范围`,
        );
      }
    } else if (selectedRowKeys.length > 0) {
      // 有勾选但不在当前页（筛选后残留勾选）
      rows = selectedOnPage;
      selectedOnly = true;
      if (!rows.length) {
        message.warning('勾选的数据不在当前列表中，请取消勾选后重新导出（将导出全部筛选结果）');
        return 0;
      }
    }
    if (!rows.length) {
      message.warning('没有可导出的数据');
      return 0;
    }
    const stamp = dayjs().format('YYYYMMDD-HHmmss');
    exportRowsToExcel(
      rows as unknown as Record<string, unknown>[],
      columns,
      `${fileName}-${stamp}`,
    );
    message.success(selectedOnly ? `已导出勾选 ${rows.length} 条` : `已导出 ${rows.length} 条`);
    return rows.length;
  } catch (e: unknown) {
    message.error(e instanceof Error ? e.message : '导出失败');
    return 0;
  } finally {
    hideLoading?.();
  }
}
