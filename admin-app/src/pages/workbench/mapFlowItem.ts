import {
  FLOW_FORMS,
  isCompletedStatus,
  isProcessingStatus,
  statusDisplay,
  type WorkbenchBizKey,
  type WorkbenchFlowItem,
} from './types';

function str(v: unknown) {
  if (v == null) return '';
  return String(v).trim();
}

function field(label: string, value: unknown) {
  const v = str(value);
  return { label, value: v || '-' };
}

function mapPayment(row: Record<string, unknown>): WorkbenchFlowItem {
  const processStatus = str(row.processStatus) || 'processing';
  const dataId = str(row.dataId);
  const id = dataId || `pay-${row.id}`;
  return {
    id,
    bizKey: 'payment-application',
    formName: '业务结账付款申请',
    dataId: dataId || undefined,
    title: '业务结账付款申请',
    statusLabel: statusDisplay(processStatus, str(row.currentNode)),
    processStatus,
    currentNode: str(row.currentNode),
    currentHandler: str(row.currentHandler),
    submitter: str(row.submitter) || str(row.applicant),
    applicant: str(row.applicant),
    submitTime: str(row.submitTime) || str(row.date) || str(row.updateTime),
    updateTime: str(row.updateTime) || str(row.submitTime),
    fields: [
      field('日期', row.date),
      field('申请人', row.applicant),
      field('部门单选', row.department),
      field('合计金额(小写)', row.totalAmount),
      field('合计金额(大写)', row.totalAmountCapital),
      field('车辆数量', row.vehicleCount),
    ],
    raw: row,
  };
}

function mapSales(row: Record<string, unknown>, bizKey: WorkbenchBizKey, formName: string): WorkbenchFlowItem {
  const processStatus = str(row.processStatus) || 'processing';
  const code = str(row.code);
  const dataId = str(row.dataId);
  // 流程中心列表 id 优先业务编号，便于与后端待办/已办 recordKey 对齐
  const id = code || dataId || `${bizKey}-${row.id || row.key}`;
  return {
    id,
    bizKey,
    formName,
    dataId: dataId || code || undefined,
    title: formName,
    statusLabel: statusDisplay(processStatus, str(row.currentNode)),
    processStatus,
    currentNode: str(row.currentNode),
    currentHandler: str(row.currentHandler),
    submitter: str(row.submitter),
    applicant: str(row.submitter),
    submitTime: str(row.submitTime) || str(row.deliveryDate),
    updateTime: str(row.updateTime) || str(row.submitTime),
    fields: [
      field('编号', row.code),
      field('出货日期', row.deliveryDate),
      field('过磅同步日期', row.syncDate),
      field('车号', row.carNo),
      field('收货单位', row.receiver),
      field('仓库', row.warehouse),
    ],
    raw: row,
  };
}

export function mapWorkbenchRow(bizKey: WorkbenchBizKey, row: Record<string, unknown>): WorkbenchFlowItem {
  if (bizKey === 'payment-application') return mapPayment(row);
  const meta = FLOW_FORMS.find((f) => f.bizKey === bizKey);
  return mapSales(row, bizKey, meta?.formName || bizKey);
}

export function matchesUserName(name: string, userNames: string[]) {
  const n = (name || '').trim();
  if (!n || userNames.length === 0) return false;
  return userNames.some((u) => u && (n === u || n.includes(u) || u.includes(n)));
}

function itemRecordKeys(it: WorkbenchFlowItem): string[] {
  const keys = [
    String(it.raw?.code ?? ''),
    it.dataId,
    it.id,
    String(it.raw?.dataId ?? ''),
    String(it.raw?.id ?? ''),
    String(it.raw?.key ?? ''),
  ]
    .map((k) => String(k || '').trim())
    .filter(Boolean);
  return Array.from(new Set(keys));
}

export type FilterByTabOptions = {
  /** true=超管：待办/已办/抄送可看全量进行中或已完成单据 */
  isSuperAdmin?: boolean;
};

/**
 * 流程中心 Tab 过滤。
 * 普通用户「我的待办 / 我处理的」只认后端任务 recordKey；
 * 不再用空负责人或姓名模糊匹配把别人的单塞进待办。
 */
export function filterByTab(
  items: WorkbenchFlowItem[],
  tab: 'todo' | 'initiated' | 'processed' | 'cc',
  userNames: string[],
  /** 后端待办 recordKey / dataId，命中则进入「我的待办」 */
  todoRecordKeys?: Set<string>,
  /** 后端已办 recordKey，命中则进入「我处理的」 */
  processedRecordKeys?: Set<string>,
  options?: FilterByTabOptions,
) {
  const isSuperAdmin = Boolean(options?.isSuperAdmin);

  if (tab === 'todo') {
    return items.filter((it) => {
      if (!isProcessingStatus(it.processStatus)) return false;
      if (isSuperAdmin) return true;
      if (!todoRecordKeys || todoRecordKeys.size === 0) return false;
      return itemRecordKeys(it).some((k) => todoRecordKeys.has(k));
    });
  }
  if (tab === 'initiated') {
    if (isSuperAdmin || userNames.length === 0) return items;
    return items.filter(
      (it) => matchesUserName(it.submitter, userNames) || matchesUserName(it.applicant, userNames),
    );
  }
  if (tab === 'processed') {
    return items.filter((it) => {
      if (processedRecordKeys && processedRecordKeys.size > 0) {
        if (itemRecordKeys(it).some((k) => processedRecordKeys.has(k))) return true;
      }
      // 超管：已结束单据可查阅；普通用户仅认已办任务 keys（上一段）
      if (!isSuperAdmin) return false;
      return isCompletedStatus(it.processStatus) || !isProcessingStatus(it.processStatus);
    });
  }
  // 抄送：暂无真实抄送任务源；普通用户空列表，超管可查阅已完成
  if (isSuperAdmin) {
    return items.filter((it) => isCompletedStatus(it.processStatus));
  }
  return [];
}
