import request from '@/utils/request';

export interface PageResult<T> {
  total: number;
  records: T;
}

export interface RetailTransferItem {
  id: number;
  tradeTime?: string;
  direction: 'OUT' | 'IN';
  amount: number;
  balance?: number;
  counterpartyAccount?: string;
  counterpartyName?: string;
  purpose?: string;
  summary?: string;
  remark?: string;
  serialNo?: string;
  retailFlag?: number;
  kingdeeVoucherId?: string;
  kingdeeVoucherNo?: string;
  kingdeeExistStatus?: number;
  kingdeeExistVoucherWord?: string;
  kingdeeExistVoucherNo?: string;
  kingdeeExistCheckedAt?: string;
}

export interface RetailTransferImportResult {
  totalRows: number;
  imported: number;
  updated?: number;
  skippedDuplicate: number;
  skippedInvalid: number;
  retailCount: number;
  sheetCount?: number;
  sheetNames?: string;
}

export interface RetailTransferExistItem {
  id: number;
  tradeTime?: string;
  counterpartyName?: string;
  amountSide?: string;
  amount?: string;
  kingdeeExistStatus?: number;
  kingdeeExistVoucherWord?: string;
  kingdeeExistVoucherNo?: string;
  message?: string;
}

export interface RetailTransferExistResult {
  total: number;
  existsCount: number;
  notExistsCount: number;
  uncheckedCount?: number;
  periodsQueried?: string[];
  kingdeeEntryCount?: number;
  kingdeeTransferPoolCount?: number;
  kingdeePoolUnusedCount?: number;
  kingdeePurchaseDays?: string[];
  notFoundByDay?: string[];
  /** 未找到按 sheet 类型，如 议价×818、日期sheet×33 */
  notFoundBySheet?: string[];
  items: RetailTransferExistItem[];
}

export function importRetailTransfer(file: File) {
  const formData = new FormData();
  formData.append('file', file);
  return request<RetailTransferImportResult>({
    url: '/kingdee/retail-transfer/import',
    method: 'post',
    data: formData,
    headers: { 'Content-Type': 'multipart/form-data' },
  });
}

export function clearRetailTransferImported() {
  return request<{ deleted: number }>({
    url: '/kingdee/retail-transfer/clear-imported',
    method: 'post',
  });
}

export function getRetailTransferItems(params: {
  pageNo?: number;
  pageSize?: number;
  counterpartyName?: string;
  direction?: string;
  retailOnly?: boolean;
  existStatus?: string;
  tradeDateStart?: string;
  tradeDateEnd?: string;
}) {
  return request<PageResult<RetailTransferItem[]>>({
    url: '/kingdee/retail-transfer/items',
    method: 'get',
    params,
  });
}

export function checkRetailTransferKingdeeExists(data: {
  ids?: number[];
  accountId?: number;
  retailOnly?: boolean;
}) {
  return request<RetailTransferExistResult>({
    url: '/kingdee/retail-transfer/check-kingdee-exists',
    method: 'post',
    data,
    timeout: 180000,
  });
}

export interface RetailTransferPushResult {
  voucherId?: string;
  voucherNumber?: string;
  voucherGroup?: string;
  explanation?: string;
  savedMode?: string;
  itemCount?: number;
}

/** ids 为空则写入全部可推送台账（已反写命中的会跳过） */
export function batchPushRetailTransferToKingdee(ids?: number[], accountId?: number) {
  return request<RetailTransferPushResult>({
    url: '/kingdee/retail-transfer/batch-push-kingdee-voucher',
    method: 'post',
    data: { ids, accountId },
    timeout: 180000,
  });
}
