import { getJdyBusinessData } from '@/api/jdy';
import { getBizLocalRows, putBizLocalRows } from '@/api/bizLocal';
import { appendBizDataLog } from '@/api/bizRecordMeta';
import { bizRecordKey } from '@/components/BizFormMetaFooter';
import { getStoredUser } from '@/config/apps';
import { formatBizDateTime, setLocalBizRows } from '@/utils/localBizStore';
import { normalizeTernaryBatteryMark } from '@/utils/ternaryBatteryMark';

type MarkRow = {
  id?: number | string;
  dataId?: string;
  code?: string;
  ternary?: unknown;
  battery?: unknown;
  updateTime?: string;
  [key: string]: unknown;
};

function norm(v: unknown): string {
  if (v == null) return '';
  return String(v).trim();
}

function rowKey(r: MarkRow): string {
  if (r.dataId) return `d:${r.dataId}`;
  if (r.id != null) return `i:${r.id}`;
  return `c:${norm(r.code)}`;
}

/** 需要从过磅回填：空 / 0 / 0.00 / NaN */
export function needsMarkRepair(val: unknown): boolean {
  if (val == null || val === '') return true;
  if (typeof val === 'number') return !Number.isFinite(val) || val === 0;
  const s = String(val).trim();
  if (!s || s === 'NaN' || s === 'null' || s === 'undefined') return true;
  if (s === '0' || s === '0.0' || s === '0.00') return true;
  return !normalizeTernaryBatteryMark(s);
}

async function fetchAllBizPages(bizKey: string): Promise<MarkRow[]> {
  // 后端单页上限 100；勿用更大 pageSize，否则 batch.length < pageSize 会提前结束
  const pageSize = 100;
  let pageNo = 1;
  const all: MarkRow[] = [];
  for (;;) {
    const res = await getJdyBusinessData(bizKey, { pageNo, pageSize });
    const batch = (res.data?.records || []) as MarkRow[];
    all.push(...batch);
    const total = Number(res.data?.total || 0);
    if (batch.length === 0 || all.length >= total || batch.length < pageSize) break;
    pageNo += 1;
    if (pageNo > 500) break;
  }
  return all;
}

function buildWeighingMarkMap(rows: MarkRow[]): Map<string, { ternary: string; battery: string }> {
  const map = new Map<string, { ternary: string; battery: string }>();
  for (const row of rows) {
    const code = norm(row.code);
    if (!code) continue;
    const ternary = normalizeTernaryBatteryMark(row.ternary);
    const battery = normalizeTernaryBatteryMark(row.battery);
    if (!ternary && !battery) continue;
    const prev = map.get(code);
    map.set(code, {
      ternary: ternary || prev?.ternary || '',
      battery: battery || prev?.battery || '',
    });
  }
  return map;
}

export interface RepairSettlementMarksResult {
  scanned: number;
  updated: number;
  skippedNoWeighing: number;
  skippedOk: number;
}

/**
 * 线上脏数据修复：结账三元/电瓶为 0/空/NaN 时，按编号从过磅查验回填 √/×。
 */
export async function repairSettlementMarksFromWeighing(): Promise<RepairSettlementMarksResult> {
  const [weighingRemote, weighingLocal, settlementLocal, settlementRemote] = await Promise.all([
    fetchAllBizPages('weighing-inspection'),
    getBizLocalRows<MarkRow>('weighing-inspection')
      .then((r) => r.data || [])
      .catch(() => [] as MarkRow[]),
    getBizLocalRows<MarkRow>('settlement')
      .then((r) => r.data || [])
      .catch(() => [] as MarkRow[]),
    fetchAllBizPages('settlement'),
  ]);

  const markByCode = buildWeighingMarkMap([...weighingRemote, ...weighingLocal]);

  const byKey = new Map<string, MarkRow>();
  for (const r of settlementRemote) byKey.set(rowKey(r), { ...r });
  for (const r of settlementLocal) byKey.set(rowKey(r), { ...byKey.get(rowKey(r)), ...r });

  const operator = getStoredUser().nickname || getStoredUser().username || '系统';
  const now = formatBizDateTime();
  const toSave: MarkRow[] = [];
  let scanned = 0;
  let updated = 0;
  let skippedNoWeighing = 0;
  let skippedOk = 0;

  for (const row of byKey.values()) {
    scanned += 1;
    const needT = needsMarkRepair(row.ternary);
    const needB = needsMarkRepair(row.battery);
    if (!needT && !needB) {
      skippedOk += 1;
      continue;
    }

    const src = markByCode.get(norm(row.code));
    if (!src) {
      skippedNoWeighing += 1;
      continue;
    }

    const keepT = normalizeTernaryBatteryMark(row.ternary);
    const keepB = normalizeTernaryBatteryMark(row.battery);
    const nextT = needT ? src.ternary : keepT;
    const nextB = needB ? src.battery : keepB;

    const fillT = needT && !!src.ternary;
    const fillB = needB && !!src.battery;
    if (!fillT && !fillB) {
      skippedNoWeighing += 1;
      continue;
    }

    toSave.push({
      ...row,
      ternary: fillT ? nextT : keepT || row.ternary,
      battery: fillB ? nextB : keepB || row.battery,
      updateTime: now,
    });
    updated += 1;
  }

  if (toSave.length) {
    await putBizLocalRows('settlement', toSave);
    const localMap = new Map(
      (settlementLocal.length ? settlementLocal : toSave).map((r) => [rowKey(r), r] as const),
    );
    for (const r of toSave) localMap.set(rowKey(r), r);
    setLocalBizRows('settlement', Array.from(localMap.values()));

    for (const row of toSave) {
      const key = bizRecordKey(row);
      if (!key) continue;
      try {
        await appendBizDataLog('settlement', key, {
          action: '数据修复',
          summary: `三元/电瓶由过磅回填：${normalizeTernaryBatteryMark(row.ternary) || '空'}/${normalizeTernaryBatteryMark(row.battery) || '空'}`,
          operatorName: operator,
        });
      } catch {
        // ignore
      }
    }
  }

  return { scanned, updated, skippedNoWeighing, skippedOk };
}
