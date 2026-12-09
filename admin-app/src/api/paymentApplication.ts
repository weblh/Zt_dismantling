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

/** 审批通过并推进下一节点；财务待办可附带 images / paymentReceipt */
export function approvePaymentApplication(
  recordKey: string,
  remarkOrOptions?:
    | string
    | {
        remark?: string;
        images?: string[];
        paymentReceipt?: string[];
      },
) {
  const payload =
    typeof remarkOrOptions === 'string' || remarkOrOptions == null
      ? { remark: remarkOrOptions || undefined }
      : {
          remark: remarkOrOptions.remark,
          images: remarkOrOptions.images,
          paymentReceipt: remarkOrOptions.paymentReceipt,
        };
  return request<Record<string, unknown>>({
    url: `/business/payment-application/${encodeURIComponent(recordKey)}/approve`,
    method: 'post',
    data: payload,
  });
}

/** 财务待办中保存图片 / 付款回执单（不推进节点） */
export function savePaymentAttachments(
  recordKey: string,
  data: {
    images?: string[];
    paymentReceipt?: string[];
    operatorName?: string;
  },
) {
  return request<Record<string, unknown>>({
    url: `/business/payment-application/${encodeURIComponent(recordKey)}/attachments`,
    method: 'post',
    data,
  });
}

/** 已上传付款回执时完结（纠偏卡在财务总监等节点） */
export function completePaymentAfterPaid(recordKey: string, operatorName?: string) {
  return request<Record<string, unknown>>({
    url: `/business/payment-application/${encodeURIComponent(recordKey)}/complete-paid`,
    method: 'post',
    data: { operatorName },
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

type PaymentTaskRow = {
  id: number;
  recordKey: string;
  nodeKey?: string;
  nodeName?: string;
  branch?: string;
  assigneeName?: string;
  action?: string;
  createdAt?: string;
  actedAt?: string;
};

/** 当前用户付款申请待办 */
export function getMyPaymentTodos() {
  return request<PaymentTaskRow[]>({
    url: '/business/payment-application/my-todos',
    method: 'get',
  });
}

/** 当前用户已办理（同意/驳回）的付款申请 */
export function getMyPaymentProcessed() {
  return request<PaymentTaskRow[]>({
    url: '/business/payment-application/my-processed',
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

/** 单条付款申请详情（钉钉「查看详情」深链 / H5） */
export function getPaymentApplicationDetail(recordKey: string) {
  return request<Record<string, unknown>>({
    url: `/business/payment-application/${encodeURIComponent(recordKey)}/detail`,
    method: 'get',
  });
}
