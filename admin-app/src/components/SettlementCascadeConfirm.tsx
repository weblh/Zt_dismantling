import { message } from 'antd';
import {
  applySettlementCascade,
  buildSettlementMasterPatch,
  findSettlementMatches,
  matchQueryFromReceipt,
  matchQueryFromWeighing,
  previewSettlementCascade,
  type FindSettlementMatchQuery,
  type SettlementCascadeSource,
} from '@/utils/settlementCascadeSync';

const SOURCE_LABEL: Record<SettlementCascadeSource, string> = {
  'weighing-inspection': '过磅查验',
  receipt: '业务收货',
  supplier: '供应商基础资料',
};

/**
 * 源头主数据变更后自动同步到关联业务结账（金额/扣款不改；吨位变化会按现有单价重算总价）。
 * 返回是否实际写入了结账。
 */
export async function offerSettlementCascade(options: {
  sourceType: SettlementCascadeSource;
  sourcePayload: Record<string, unknown>;
  matchQuery: FindSettlementMatchQuery;
}): Promise<boolean> {
  const patch = buildSettlementMasterPatch(options.sourcePayload, options.sourceType);
  const matches = await findSettlementMatches(options.matchQuery);
  const previews = previewSettlementCascade(matches, patch);
  if (!previews.length) return false;

  const n = await applySettlementCascade(previews, patch, SOURCE_LABEL[options.sourceType]);
  if (n > 0) {
    const codes = previews
      .map((p) => p.code)
      .filter(Boolean)
      .slice(0, 3)
      .join('、');
    const more = previews.length > 3 ? ` 等${previews.length}条` : '';
    message.success(`已同步业务结账主数据：${codes}${more}`);
  }
  return n > 0;
}

export async function offerSettlementCascadeFromWeighing(options: {
  before: { code?: string; plateNumber?: string };
  after: Record<string, unknown>;
}): Promise<boolean> {
  return offerSettlementCascade({
    sourceType: 'weighing-inspection',
    sourcePayload: options.after,
    matchQuery: matchQueryFromWeighing(options.before, {
      code: String(options.after.code || ''),
      plateNumber: String(options.after.plateNumber || ''),
    }),
  });
}

export async function offerSettlementCascadeFromReceipt(options: {
  before: { plateNo?: string };
  after: Record<string, unknown>;
}): Promise<boolean> {
  return offerSettlementCascade({
    sourceType: 'receipt',
    sourcePayload: options.after,
    matchQuery: matchQueryFromReceipt(options.before, {
      plateNo: String(options.after.plateNo || ''),
    }),
  });
}

export async function offerSettlementCascadeFromSupplier(options: {
  oldName: string;
  newName: string;
}): Promise<boolean> {
  const oldName = (options.oldName || '').trim();
  const newName = (options.newName || '').trim();
  if (!oldName || !newName || oldName === newName) return false;
  return offerSettlementCascade({
    sourceType: 'supplier',
    sourcePayload: { supplierName: newName },
    matchQuery: { supplierName: oldName },
  });
}
