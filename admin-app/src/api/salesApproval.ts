import request from '@/utils/request';

export type SalesApprovalBizKey = 'finished-product-approval' | 'part-approval';

export type SalesProcessPatch = {
  dataId?: string;
  processStatus?: string;
  currentNode?: string;
  currentHandler?: string;
  message?: string;
};

/** 审批通过并推进下一节点 */
export function approveSalesApproval(
  bizKey: SalesApprovalBizKey,
  recordKey: string,
  remark?: string,
) {
  return request<SalesProcessPatch>({
    url: `/business/sales-approval/${encodeURIComponent(bizKey)}/${encodeURIComponent(recordKey)}/approve`,
    method: 'post',
    data: { remark },
  });
}

/** 审批驳回 */
export function rejectSalesApproval(
  bizKey: SalesApprovalBizKey,
  recordKey: string,
  remark?: string,
) {
  return request<SalesProcessPatch>({
    url: `/business/sales-approval/${encodeURIComponent(bizKey)}/${encodeURIComponent(recordKey)}/reject`,
    method: 'post',
    data: { remark },
  });
}

/** 当前用户是否有该单待办（超管可代批）；附带运行时流程态便于前端同步 */
export function canActSalesApproval(
  bizKey: SalesApprovalBizKey,
  recordKey: string,
  altKeys?: string[],
) {
  const alts = (altKeys || []).map((k) => String(k || '').trim()).filter(Boolean);
  const qs = alts.length ? `?altKeys=${encodeURIComponent(alts.join(','))}` : '';
  return request<{
    canAct: boolean;
    recordKey?: string;
    processStatus?: string;
    currentNode?: string;
    currentHandler?: string;
  }>({
    url: `/business/sales-approval/${encodeURIComponent(bizKey)}/${encodeURIComponent(recordKey)}/can-act${qs}`,
    method: 'get',
  });
}

/** 驳回后重新提交（再次进入库管） */
export function resubmitSalesApproval(
  bizKey: SalesApprovalBizKey,
  recordKey: string,
  operatorName?: string,
) {
  return request<SalesProcessPatch>({
    url: `/business/record/${encodeURIComponent(bizKey)}/${encodeURIComponent(recordKey)}/timeline/start`,
    method: 'post',
    data: {
      operatorName,
      currentNode: '库管',
      processStatus: '审批中',
    },
  });
}

type SalesTaskRow = {
  id: number;
  recordKey: string;
  nodeKey?: string;
  nodeName?: string;
  assigneeName?: string;
  action?: string;
  createdAt?: string;
  actedAt?: string;
};

/** 当前用户销售审批待办 */
export function getMySalesTodos(bizKey: SalesApprovalBizKey) {
  return request<SalesTaskRow[]>({
    url: `/business/sales-approval/${encodeURIComponent(bizKey)}/my-todos`,
    method: 'get',
  });
}

/** 当前用户已办理（同意/驳回）的销售审批 */
export function getMySalesProcessed(bizKey: SalesApprovalBizKey) {
  return request<SalesTaskRow[]>({
    url: `/business/sales-approval/${encodeURIComponent(bizKey)}/my-processed`,
    method: 'get',
  });
}
