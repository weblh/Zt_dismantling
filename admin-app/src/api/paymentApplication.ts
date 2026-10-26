import request from '@/utils/request';

export interface ProcessNode {
  id: number;
  nodeKey: string;
  nodeName: string;
  nodeType: string;
  sortOrder: number;
  branch: string;
  description?: string;
}

export interface ProcessTimelineItem {
  id: number;
  recordKey: string;
  nodeKey?: string;
  nodeName?: string;
  action?: string;
  operatorName?: string;
  remark?: string;
  createdAt?: string;
}

export interface RecordComment {
  id: number;
  recordKey: string;
  content: string;
  authorName?: string;
  createdAt?: string;
}

export interface DataLogItem {
  id: number;
  recordKey: string;
  action?: string;
  operatorName?: string;
  summary?: string;
  createdAt?: string;
}

/** 本系统本地提交并启动流程（不向简道云发送） */
export function submitPaymentApplication(data: Record<string, unknown>) {
  return request<Record<string, unknown>>({
    url: '/business/payment-application/submit',
    method: 'post',
    data,
    timeout: 60000,
  });
}

/** 审批通过并推进下一节点 */
export function approvePaymentApplication(recordKey: string, remark?: string) {
  return request<Record<string, unknown>>({
    url: `/business/payment-application/${encodeURIComponent(recordKey)}/approve`,
    method: 'post',
    data: { remark },
  });
}

/** 审批驳回 */
export function rejectPaymentApplication(recordKey: string, remark?: string) {
  return request<Record<string, unknown>>({
    url: `/business/payment-application/${encodeURIComponent(recordKey)}/reject`,
    method: 'post',
    data: { remark },
  });
}

/** 当前用户付款申请待办 */
export function getMyPaymentTodos() {
  return request<
    {
      id: number;
      recordKey: string;
      nodeKey?: string;
      nodeName?: string;
      branch?: string;
      assigneeName?: string;
      createdAt?: string;
    }[]
  >({
    url: '/business/payment-application/my-todos',
    method: 'get',
  });
}

export function getPaymentProcessNodes() {
  return request<ProcessNode[]>({
    url: '/business/payment-application/process-nodes',
    method: 'get',
  });
}

export function getPaymentTimeline(recordKey: string) {
  return request<ProcessTimelineItem[]>({
    url: `/business/payment-application/${encodeURIComponent(recordKey)}/timeline`,
    method: 'get',
  });
}

export function getPaymentComments(recordKey: string) {
  return request<RecordComment[]>({
    url: `/business/payment-application/${encodeURIComponent(recordKey)}/comments`,
    method: 'get',
  });
}

export function addPaymentComment(recordKey: string, content: string, authorName?: string) {
  return request<RecordComment>({
    url: `/business/payment-application/${encodeURIComponent(recordKey)}/comments`,
    method: 'post',
    data: { content, authorName },
  });
}

export function getPaymentDataLogs(recordKey: string) {
  return request<DataLogItem[]>({
    url: `/business/payment-application/${encodeURIComponent(recordKey)}/logs`,
    method: 'get',
  });
}

/** 散户付款钉钉 OA 审批快照 */
export function getPaymentOaDetail(recordKey: string) {
  return request<Record<string, unknown>>({
    url: `/business/payment-application/${encodeURIComponent(recordKey)}/oa-detail`,
    method: 'get',
  });
}
