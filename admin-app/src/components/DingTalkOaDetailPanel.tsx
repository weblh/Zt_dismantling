import { useEffect, useState } from 'react';
import { Alert, Empty, Spin, Timeline, Typography } from 'antd';

const { Text, Paragraph } = Typography;

type Props = {
  load: () => Promise<{ data?: Record<string, unknown> }>;
  open: boolean;
};

/** 钉钉 OA 审批快照展示（节点/意见/评论等） */
export default function DingTalkOaDetailPanel({ load, open }: Props) {
  const [loading, setLoading] = useState(false);
  const [payload, setPayload] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    load()
      .then((res) => {
        if (!cancelled) setPayload((res.data as Record<string, unknown>) || null);
      })
      .catch(() => {
        if (!cancelled) setPayload(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, load]);

  if (loading) return <Spin />;
  const instances = (payload?.instances as Record<string, unknown>[]) || [];
  if (!instances.length) {
    return <Empty description="暂无钉钉 OA 实例" />;
  }

  return (
    <div>
      {instances.map((inst, idx) => {
        const snap = (inst.snapshot as Record<string, unknown>) || {};
        const tasks = (snap.tasks as unknown[]) || (snap.operationRecords as unknown[]) || [];
        const comments = (snap.comments as unknown[]) || [];
        return (
          <div key={String(inst.processInstanceId || idx)} style={{ marginBottom: 24 }}>
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 12 }}
              message={String(inst.formTitle || '钉钉审批')}
              description={
                <div>
                  <div>实例：{String(inst.processInstanceId || '-')}</div>
                  <div>阶段：{String(inst.phase || '-')}</div>
                  <div>结果：{String(inst.approvalResult || '-')}</div>
                  {inst.approvalUrl ? (
                    <div>
                      <a href={String(inst.approvalUrl)} target="_blank" rel="noreferrer">
                        打开钉钉审批页
                      </a>
                    </div>
                  ) : null}
                </div>
              }
            />
            <Text strong>办理记录</Text>
            {tasks.length ? (
              <Timeline
                style={{ marginTop: 12 }}
                items={tasks.map((t, i) => {
                  const row = (t || {}) as Record<string, unknown>;
                  const title =
                    String(row.activityName || row.showName || row.nodeName || row.userName || `节点${i + 1}`);
                  const result = String(row.result || row.type || row.operationType || '');
                  const remark = String(row.remark || row.comment || row.content || '');
                  return {
                    children: (
                      <div>
                        <div>
                          {title} {result ? `· ${result}` : ''}
                        </div>
                        {remark ? <Paragraph type="secondary">{remark}</Paragraph> : null}
                      </div>
                    ),
                  };
                })}
              />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无节点记录（Stream 补齐后可见）" />
            )}
            <Text strong>评论</Text>
            {comments.length ? (
              <ul style={{ marginTop: 8 }}>
                {comments.map((c, i) => {
                  const row = (c || {}) as Record<string, unknown>;
                  return (
                    <li key={i}>
                      {String(row.userName || row.userid || '用户')}：
                      {String(row.content || row.comment || row.text || JSON.stringify(row))}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Paragraph type="secondary">暂无评论</Paragraph>
            )}
          </div>
        );
      })}
    </div>
  );
}
