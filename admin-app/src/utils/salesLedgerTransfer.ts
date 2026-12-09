import {
  getLocalBizRows,
  setLocalBizRows,
  formatBizDateTime,
  hydrateLocalBizRowsFromServer,
} from '@/utils/localBizStore';
import { upsertSalesLocalRow } from '@/utils/salesApprovalRows';
import { resolveSalesApprovalRecordKey } from '@/utils/salesApprovalRecordKey';

export type SalesApprovalBizKey = 'finished-product-approval' | 'part-approval';
export type SalesLedgerBizKey = 'finished-product-ledger' | 'part-ledger';

export function ledgerBizKeyOf(approvalBizKey: SalesApprovalBizKey): SalesLedgerBizKey {
  return approvalBizKey === 'finished-product-approval'
    ? 'finished-product-ledger'
    : 'part-ledger';
}

function isPassedStatus(status?: string) {
  const s = String(status || '').trim();
  return s === '已通过' || s === '已完成' || s === 'completed' || s === '流转完成';
}

/** 审批单字段映射为台账行（同编号 upsert） */
export function mapApprovalToLedgerRow(
  record: Record<string, unknown>,
  operator?: string,
): Record<string, unknown> {
  const code = resolveSalesApprovalRecordKey(record);
  const now = formatBizDateTime();
  return {
    code,
    key: code || String(record.key || Date.now()),
    id: record.id ?? Date.now(),
    deliveryDate: record.deliveryDate ?? '',
    syncDate: record.syncDate ?? '',
    carNo: record.carNo ?? '',
    receiver: record.receiver ?? '',
    warehouse: record.warehouse ?? '',
    productName: record.productName ?? '',
    productNameColor: record.productNameColor ?? 'default',
    model: record.model ?? '',
    grossWeight: record.grossWeight ?? 0,
    tareWeight: record.tareWeight ?? 0,
    netWeight: record.netWeight ?? 0,
    contractNo: record.contractNo ?? '',
    unitPrice: record.unitPrice ?? 0,
    totalPrice: record.totalPrice ?? 0,
    customer: record.customer ?? '',
    address: record.address ?? '',
    contact: record.contact ?? '',
    paymentStatus: record.paymentStatus ?? '',
    outWeight: record.outWeight ?? 0,
    actualAmount: record.actualAmount ?? record.timeAmount ?? 0,
    description: record.description ?? record.remark ?? '',
    submitter: record.submitter || operator || '系统',
    submitTime: record.submitTime || now,
    updateTime: now,
    sourceApprovalCode: code,
    fromApproval: true,
  };
}

/**
 * 审批通过后写入对应台账本地库（前端兜底；后端也会写）。
 * 先 hydrate 服务端再 upsert，避免未拉取时全量 PUT 覆盖其它入账行。
 */
export async function pushApprovalToLedgerLocal(
  approvalBizKey: SalesApprovalBizKey,
  record: Record<string, unknown> | null | undefined,
  processStatus?: string,
  operator?: string,
): Promise<boolean> {
  if (!record) return false;
  if (!isPassedStatus(processStatus ?? String(record.processStatus || ''))) return false;
  const code = resolveSalesApprovalRecordKey(record);
  if (!code) return false;
  const ledgerKey = ledgerBizKeyOf(approvalBizKey);
  const row = mapApprovalToLedgerRow(record, operator) as {
    id: number;
    code?: string;
    dataId?: string;
    key?: string;
    updateTime?: string;
    submitTime?: string;
  };
  await hydrateLocalBizRowsFromServer<{ id?: number | string }>(ledgerKey);
  const next = upsertSalesLocalRow(
    getLocalBizRows<{
      id?: number | string;
      code?: string;
      dataId?: string;
      key?: string;
      updateTime?: string;
      submitTime?: string;
    }>(ledgerKey),
    row,
  );
  setLocalBizRows(ledgerKey, next);
  return true;
}
