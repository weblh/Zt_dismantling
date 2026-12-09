import { resolveSalesApprovalRecordKey } from '@/utils/salesApprovalRecordKey';

export type SalesRow = {
  id?: number | string;
  code?: string;
  dataId?: string;
  key?: string;
  updateTime?: string;
  submitTime?: string;
  processStatus?: string;
  currentNode?: string;
  currentHandler?: string;
};

function idSortValue(id: number | string | undefined): number {
  const n = Number(id);
  return Number.isFinite(n) ? n : 0;
}

function rowIdentity(row: SalesRow): string {
  return resolveSalesApprovalRecordKey(row) || `id:${row.id}`;
}

function timeMs(v?: string): number {
  if (!v) return 0;
  const t = Date.parse(String(v).replace(/-/g, '/'));
  return Number.isFinite(t) ? t : 0;
}

/** 同编号保留更新更晚的一条；并列时保留 id 更大的（较新本地单） */
function pickBetter<T extends SalesRow>(a: T, b: T): T {
  const ta = Math.max(timeMs(a.updateTime), timeMs(a.submitTime));
  const tb = Math.max(timeMs(b.updateTime), timeMs(b.submitTime));
  if (tb !== ta) return tb > ta ? b : a;
  return idSortValue(b.id) >= idSortValue(a.id) ? b : a;
}

/** 列表 React key：优先业务编号，禁止多行共用同一个 dataId */
export function salesRowReactKey(row: SalesRow, index = 0): string {
  const code = String(row.code ?? '').trim();
  if (code) return code;
  const id = row.id != null ? String(row.id) : '';
  if (id) return `id:${id}`;
  const dataId = String(row.dataId ?? '').trim();
  if (dataId) return `did:${dataId}:${id || index}`;
  const key = String(row.key ?? '').trim();
  if (key) return key;
  return `row:${index}`;
}

/**
 * 按业务编号（无编号则 dataId/id）去重，并规范 key，消除「同号两行 / 重复 React key」。
 */
export function dedupeSalesApprovalRows<T extends SalesRow>(rows: T[]): T[] {
  if (!rows.length) return rows;
  const map = new Map<string, T>();
  for (const row of rows) {
    const key = rowIdentity(row);
    const prev = map.get(key);
    map.set(key, prev ? pickBetter(prev, row) : row);
  }
  const seen = new Set<string>();
  return Array.from(map.values()).map((row, index) => {
    let reactKey = salesRowReactKey(row, index);
    if (seen.has(reactKey)) {
      reactKey = `${reactKey}#${row.id || index}`;
    }
    seen.add(reactKey);
    return { ...row, key: reactKey };
  });
}

/**
 * 本地 + 远端合并：以业务编号为主键（不是本地数字 id）。
 * 业务字段本地优先；流程态远端优先。
 */
export function mergeLocalRemoteSalesRows<T extends SalesRow>(local: T[], remote: T[]): T[] {
  const remoteByKey = new Map<string, T>();
  for (const r of remote) {
    const k = rowIdentity(r);
    const prev = remoteByKey.get(k);
    remoteByKey.set(k, prev ? pickBetter(prev, r) : r);
  }

  const localByKey = new Map<string, T>();
  for (const l of local) {
    const k = rowIdentity(l);
    const prev = localByKey.get(k);
    localByKey.set(k, prev ? pickBetter(prev, l) : l);
  }

  const localOnly: T[] = [];
  for (const [k, loc] of localByKey) {
    if (!remoteByKey.has(k)) localOnly.push(loc);
  }

  const remoteMerged: T[] = [];
  for (const [k, rem] of remoteByKey) {
    const loc = localByKey.get(k);
    if (!loc) {
      remoteMerged.push(rem);
      continue;
    }
    const lr = loc as Record<string, unknown>;
    const rr = rem as Record<string, unknown>;
    const code = String(loc.code || rem.code || '').trim();
    remoteMerged.push({
      ...rem,
      ...loc,
      code: code || loc.code || rem.code,
      key: code || salesRowReactKey(loc) || salesRowReactKey(rem),
      processStatus: rr.processStatus ?? lr.processStatus,
      currentNode: rr.currentNode ?? lr.currentNode,
      currentHandler: rr.currentHandler ?? lr.currentHandler,
    } as T);
  }

  return dedupeSalesApprovalRows([...localOnly, ...remoteMerged]);
}

/** 写入本地前按编号 upsert，避免同号多条堆进 localStorage */
export function upsertSalesLocalRow<T extends SalesRow>(rows: T[], row: T): T[] {
  const key = rowIdentity(row);
  const idx = rows.findIndex((r) => rowIdentity(r) === key);
  if (idx < 0) return dedupeSalesApprovalRows([row, ...rows]);
  const next = [...rows];
  next[idx] = { ...next[idx], ...row, id: next[idx].id || row.id };
  return dedupeSalesApprovalRows(next);
}

/** 收集已占用编号（列表 + 本地） */
export function collectUsedSalesCodes(
  ...lists: Array<Array<{ code?: string | null } | null | undefined> | null | undefined>
): string[] {
  const out: string[] = [];
  for (const list of lists) {
    if (!list) continue;
    for (const row of list) {
      const code = String(row?.code ?? '').trim();
      if (code) out.push(code);
    }
  }
  return out;
}
