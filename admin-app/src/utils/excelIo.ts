import type { Key } from 'react';
import { message } from 'antd';
import dayjs from 'dayjs';
import * as XLSX from 'xlsx';

export type ExcelColumn = {
  /** 字段 key，对应行对象属性 */
  key: string;
  /** Excel 表头 */
  title: string;
  /** 导出时格式化；默认取 row[key] */
  exportValue?: (row: Record<string, unknown>) => string | number | boolean | null | undefined;
  /** 导入时解析单元格 */
  importParse?: (raw: unknown) => unknown;
};

export type ImportMode = 'only_add' | 'update' | 'overwrite';

function cellToString(raw: unknown): string {
  if (raw == null) return '';
  if (raw instanceof Date) {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${raw.getFullYear()}-${pad(raw.getMonth() + 1)}-${pad(raw.getDate())}`;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Excel 日期序列号（约 2000–2100）
    if (raw > 30000 && raw < 80000) {
      const parsed = XLSX.SSF.parse_date_code(raw);
      if (parsed) {
        const pad = (n: number) => String(n).padStart(2, '0');
        return `${parsed.y}-${pad(parsed.m)}-${pad(parsed.d)}`;
      }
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

/** 解析 Excel 为首行表头 + 数据行 */
export async function parseExcelFile(file: File): Promise<{ headers: string[]; rows: unknown[][] }> {
  const buf = await file.arrayBuffer();
  const book = XLSX.read(buf, { type: 'array', cellDates: true });
  const sheetName = book.SheetNames[0];
  if (!sheetName) return { headers: [], rows: [] };
  const sheet = book.Sheets[sheetName];
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: true,
  }) as unknown[][];
  if (!aoa.length) return { headers: [], rows: [] };
  const headers = (aoa[0] || []).map((h) => String(h ?? '').trim());
  const rows = aoa.slice(1).filter((r) => r.some((c) => c != null && String(c).trim() !== ''));
  return { headers, rows };
}

/** 按列定义把 Excel 行映射为对象（表头匹配 title，忽略空格差异） */
export function mapExcelRowsToObjects(
  headers: string[],
  rows: unknown[][],
  columns: ExcelColumn[],
): Record<string, unknown>[] {
  const normHeaders = headers.map(normalizeHeader);
  const indexByKey = new Map<string, number>();
  columns.forEach((col) => {
    const want = normalizeHeader(col.title);
    const idx = normHeaders.findIndex((h) => h === want);
    if (idx >= 0) indexByKey.set(col.key, idx);
  });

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

export async function parseExcelToObjects(
  file: File,
  columns: ExcelColumn[],
): Promise<Record<string, unknown>[]> {
  const { headers, rows } = await parseExcelFile(file);
  return mapExcelRowsToObjects(headers, rows, columns);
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
 * 列表导出：有勾选则导勾选，否则导 allRows。
 * @returns 导出条数；无数据返回 0
 */
export function exportListRows<T>(options: {
  allRows: T[];
  selectedRowKeys: Key[];
  columns: ExcelColumn[];
  fileName: string;
  rowKey?: (row: T) => Key;
}): number {
  const {
    allRows,
    selectedRowKeys,
    columns,
    fileName,
    rowKey = (r) => (r as { id?: Key }).id ?? '',
  } = options;
  let rows = allRows;
  let selectedOnly = false;
  if (selectedRowKeys.length > 0) {
    const keySet = new Set(selectedRowKeys.map(String));
    rows = allRows.filter((r) => keySet.has(String(rowKey(r))));
    selectedOnly = true;
    if (!rows.length) {
      message.warning('勾选的数据不在当前列表中，请重新勾选');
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
}
