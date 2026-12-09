/**
 * 成品/配件销售审批的流程与日志主键。
 * 一律优先业务编号，避免多单共用 dataId/本地 id 导致串单。
 */
export function resolveSalesApprovalRecordKey(
  row: {
    code?: unknown;
    dataId?: unknown;
    id?: unknown;
    key?: unknown;
  } | null | undefined,
): string {
  if (!row) return '';
  const code = String(row.code ?? '').trim();
  if (code) return code;
  const dataId = String(row.dataId ?? '').trim();
  if (dataId) return dataId;
  if (row.id != null && String(row.id).trim()) return String(row.id).trim();
  const key = String(row.key ?? '').trim();
  return key;
}

export function isSalesApprovalBizKey(bizKey: string | undefined | null): boolean {
  return bizKey === 'finished-product-approval' || bizKey === 'part-approval';
}
