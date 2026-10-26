import { Modal, message } from 'antd';
import {
  applySettlementCascade,
  buildSettlementMasterPatch,
  findSettlementMatches,
  matchQueryFromReceipt,
  matchQueryFromWeighing,
  previewSettlementCascade,
  type FindSettlementMatchQuery,
  type SettlementCascadePreview,
  type SettlementCascadeSource,
  type SettlementMasterPatch,
} from '@/utils/settlementCascadeSync';

const SOURCE_LABEL: Record<SettlementCascadeSource, string> = {
  'weighing-inspection': '过磅查验',
  receipt: '业务收货',
  supplier: '供应商基础资料',
};

function buildConfirmContent(previews: SettlementCascadePreview[]) {
  return (
    <div style={{ maxHeight: 360, overflow: 'auto' }}>
      <p style={{ marginBottom: 8 }}>
        检测到 <strong>{previews.length}</strong> 条业务结账主数据可同步（金额/扣款不会修改）。是否同步？
      </p>
      {previews.map((p) => (
        <div
          key={p.id}
          style={{
            marginBottom: 10,
            padding: '8px 10px',
            background: '#fafafa',
            borderRadius: 6,
            border: '1px solid #f0f0f0',
          }}
        >
          <div style={{ fontWeight: 600, marginBottom: 4 }}>
            编号 {p.code}　车牌 {p.plateNumber}
          </div>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {p.changes.map((c) => (
              <li key={c.field}>
                {c.label}：{c.from} → {c.to}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** 弹出确认；确定则写入结账，取消则跳过。返回是否执行了同步。 */
export function confirmSettlementCascade(
  previews: SettlementCascadePreview[],
  patch: SettlementMasterPatch,
  sourceType: SettlementCascadeSource,
): Promise<boolean> {
  if (!previews.length) return Promise.resolve(false);

  return new Promise((resolve) => {
    Modal.confirm({
      title: '同步关联业务结账',
      width: 520,
      content: buildConfirmContent(previews),
      okText: '同步结账',
      cancelText: '仅保存源头',
      onOk: async () => {
        const n = await applySettlementCascade(previews, patch, SOURCE_LABEL[sourceType]);
        if (n > 0) {
          message.success(`已同步 ${n} 条业务结账主数据`);
        }
        resolve(true);
      },
      onCancel: () => resolve(false),
    });
  });
}

export async function offerSettlementCascade(options: {
  sourceType: SettlementCascadeSource;
  sourcePayload: Record<string, unknown>;
  matchQuery: FindSettlementMatchQuery;
}): Promise<boolean> {
  const patch = buildSettlementMasterPatch(options.sourcePayload, options.sourceType);
  const matches = await findSettlementMatches(options.matchQuery);
  const previews = previewSettlementCascade(matches, patch);
  if (!previews.length) return false;
  return confirmSettlementCascade(previews, patch, options.sourceType);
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
