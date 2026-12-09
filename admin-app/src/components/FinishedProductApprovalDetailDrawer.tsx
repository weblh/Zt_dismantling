import { useEffect, useState, type ReactNode } from 'react';
import {
  Drawer,
  Tabs,
  Timeline,
  Empty,
  Button,
  Tag,
  Image,
  Row,
  Col,
  Spin,
  Space,
  message,
} from 'antd';
import { PartitionOutlined } from '@ant-design/icons';
import { useIsMobile } from '@/hooks/useIsMobile';
import { getStoredUser } from '@/config/apps';
import FinishedProductApprovalProcessModal from '@/components/FinishedProductApprovalProcessModal';
import BizRecordSidePanel from '@/components/BizRecordSidePanel';
import { getBizTimeline, type ProcessTimelineItem } from '@/api/bizRecordMeta';
import {
  approveSalesApproval,
  canActSalesApproval,
  rejectSalesApproval,
  resubmitSalesApproval,
} from '@/api/salesApproval';
import { getLocalBizRows, setLocalBizRows } from '@/utils/localBizStore';
import { batchStartImportProcesses } from '@/utils/bizImportProcess';
import { resolveSalesApprovalRecordKey } from '@/utils/salesApprovalRecordKey';
import { pushApprovalToLedgerLocal } from '@/utils/salesLedgerTransfer';

/** 成品销售审批单真实审批流：发起 → 销售 → 库管 → 财务 → 副总经理（右旁抄送）→ 流程结束 */

function resolveLocalImage(url?: string): string {
  if (!url) return '';
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  // /images/** 挂站点根，勿拼 Vite BASE（议价 /bargain-web 会 404）
  if (url.startsWith('/images/')) return url;
  const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  return url.startsWith('/') ? `${base}${url}` : url;
}

function ImageStack({ urls }: { urls?: string[] | string | null }) {
  const list = (Array.isArray(urls) ? urls : urls ? [urls] : [])
    .map((u) => resolveLocalImage(String(u)))
    .filter(Boolean);
  if (list.length === 0) return <span style={{ color: '#999' }}>-</span>;
  return (
    <Image.PreviewGroup items={list}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {list.slice(0, 6).map((url, i) => (
          <Image
            key={`${url}-${i}`}
            src={url}
            width={72}
            height={54}
            style={{ objectFit: 'cover', borderRadius: 4, border: '1px solid #f0f0f0' }}
          />
        ))}
        {list.length > 6 && <span style={{ color: '#666', fontSize: 12 }}>+{list.length - 6}</span>}
      </div>
    </Image.PreviewGroup>
  );
}

function display(v: unknown) {
  if (v == null || v === '') return '-';
  return String(v);
}

function num(v: unknown) {
  if (v == null || v === '') return '-';
  const n = Number(v);
  return Number.isFinite(n) ? n.toFixed(2) : String(v);
}

function FieldBlock({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ color: '#8c8c8c', fontSize: 12, marginBottom: 4 }}>{label}</div>
      <div style={{ color: '#262626', fontSize: 14, minHeight: 22 }}>{children}</div>
    </div>
  );
}

export interface FinishedProductApprovalDetailRecord {
  key?: string;
  id?: number | string;
  dataId?: string;
  code?: string;
  deliveryDate?: string;
  poundNo?: string;
  syncDate?: string;
  carNo?: string;
  receiver?: string;
  warehouse?: string;
  productName?: string;
  productNameColor?: string;
  model?: string;
  grossWeight?: number;
  tareWeight?: number;
  deductWeight?: number;
  netWeight?: number;
  contractNo?: string;
  unitPrice?: number;
  totalPrice?: number;
  customer?: string;
  address?: string;
  contact?: string;
  paymentStatus?: string;
  outWeight?: number;
  timeAmount?: number;
  description?: string;
  remark?: string;
  image?: string[] | string;
  attachment?: string[] | string;
  submitter?: string;
  submitTime?: string;
  updateTime?: string;
  processStatus?: string;
  currentNode?: string;
  currentHandler?: string;
}

interface Props {
  open: boolean;
  record: FinishedProductApprovalDetailRecord | null;
  onClose: () => void;
  autoShowProcess?: boolean;
  /** H5 二级详情页：不套 Drawer，直接页面内嵌 */
  asPage?: boolean;
  onProcessUpdated?: (patch: {
    processStatus?: string;
    currentNode?: string;
    currentHandler?: string;
  }) => void;
}

function isRejectedStatus(status?: string) {
  const s = (status || '').trim();
  return s === '已驳回' || s.includes('驳回') || s === 'rejected' || s.includes('否决');
}

function statusTag(processStatus?: string) {
  const s = (processStatus || '').trim();
  if (s === '已通过' || s === '已完成' || s === 'completed' || s === '流转完成') {
    return <Tag color="green">{s === 'completed' ? '流转完成' : s || '已通过'}</Tag>;
  }
  if (isRejectedStatus(s)) return <Tag color="red">已驳回</Tag>;
  if (s === '审批中' || s === 'processing' || s === '处理中') {
    return <Tag color="blue">{s === 'processing' ? '处理中' : s}</Tag>;
  }
  return <Tag>{s || '-'}</Tag>;
}

const BIZ_KEY = 'finished-product-approval';

export default function FinishedProductApprovalDetailDrawer({
  open,
  record,
  onClose,
  autoShowProcess,
  asPage,
  onProcessUpdated,
}: Props) {
  const isMobile = useIsMobile();
  const user = getStoredUser();
  const [tab, setTab] = useState('flow');
  const [processOpen, setProcessOpen] = useState(false);
  const [loadingTimeline, setLoadingTimeline] = useState(false);
  const [apiTimeline, setApiTimeline] = useState<ProcessTimelineItem[]>([]);
  const [view, setView] = useState<FinishedProductApprovalDetailRecord | null>(record);
  const [canAct, setCanAct] = useState(false);
  const [acting, setActing] = useState(false);

  // 一律只用业务编号，禁止再用 id/dataId 去串其它单的流程
  const recordKey = resolveSalesApprovalRecordKey(view || record);

  useEffect(() => {
    setView(record);
  }, [record]);

  useEffect(() => {
    if (open && autoShowProcess) {
      setProcessOpen(true);
    }
  }, [open, autoShowProcess, recordKey]);

  const matchLocalRow = (
    row: FinishedProductApprovalDetailRecord & { id?: number; key?: string; code?: string },
  ) => {
    if (!recordKey) return false;
    return (
      String(row.code || '') === recordKey ||
      String(row.dataId || '') === recordKey ||
      String(row.id || '') === recordKey ||
      String(row.key || '') === recordKey
    );
  };

  const applyLocalPatch = (patch: {
    processStatus?: string;
    currentNode?: string;
    currentHandler?: string;
  }) => {
    setView((prev) => (prev ? { ...prev, ...patch } : prev));
    onProcessUpdated?.(patch);
    try {
      const local = getLocalBizRows<FinishedProductApprovalDetailRecord & { id?: number; key?: string }>(BIZ_KEY);
      const idx = local.findIndex(matchLocalRow);
      if (idx >= 0) {
        const next = [...local];
        next[idx] = { ...next[idx], ...patch };
        setLocalBizRows(BIZ_KEY, next);
      }
    } catch {
      // ignore
    }
  };

  const syncRuntimeFromAct = (act?: {
    canAct?: boolean;
    recordKey?: string;
    processStatus?: string;
    currentNode?: string;
    currentHandler?: string;
  }) => {
    if (!act) return;
    // 后端若解析到别的 key，绝不用其状态覆盖当前编号
    const actKey = String(act.recordKey || '').trim();
    if (actKey && recordKey && actKey !== recordKey) {
      setCanAct(false);
      return;
    }
    setCanAct(Boolean(act.canAct));
    if (act.processStatus == null && act.currentNode == null && act.currentHandler == null) return;
    applyLocalPatch({
      processStatus: act.processStatus != null ? String(act.processStatus) : undefined,
      currentNode: act.currentNode != null ? String(act.currentNode) : undefined,
      currentHandler: act.currentHandler != null ? String(act.currentHandler) : undefined,
    });
  };

  /** 流程时间早于本单提交时间 → 编号复用残留，需强制重开 */
  const isStaleTimeline = (items: ProcessTimelineItem[], submitTime?: string) => {
    if (!items.length || !submitTime) return false;
    const submitMs = Date.parse(String(submitTime).replace(/-/g, '/'));
    if (!Number.isFinite(submitMs)) return false;
    return items.every((item) => {
      const t = Date.parse(String(item.createdAt || '').replace(/-/g, '/'));
      return Number.isFinite(t) && t < submitMs - 30_000;
    });
  };

  const reloadSide = async () => {
    if (!recordKey) return;
    setLoadingTimeline(true);
    try {
      const [tl, act] = await Promise.all([
        getBizTimeline(BIZ_KEY, recordKey),
        canActSalesApproval(BIZ_KEY, recordKey).catch(() => ({
          data: { canAct: false as boolean },
        })),
      ]);
      let items = tl.data || [];
      if (isStaleTimeline(items, view?.submitTime || record?.submitTime)) {
        await batchStartImportProcesses({
          bizKey: BIZ_KEY,
          recordKeys: [recordKey],
          operatorName: user.nickname || user.username || '系统',
          notify: false,
        });
        const [tl2, act2] = await Promise.all([
          getBizTimeline(BIZ_KEY, recordKey),
          canActSalesApproval(BIZ_KEY, recordKey).catch(() => ({
            data: { canAct: false as boolean },
          })),
        ]);
        items = tl2.data || [];
        setApiTimeline(items);
        syncRuntimeFromAct(act2.data);
      } else {
        setApiTimeline(items);
        syncRuntimeFromAct(act.data);
      }
    } catch {
      setApiTimeline([]);
      setCanAct(false);
    } finally {
      setLoadingTimeline(false);
    }
  };

  useEffect(() => {
    if (!open) {
      setTab('flow');
      setProcessOpen(false);
      setApiTimeline([]);
      setCanAct(false);
      return;
    }
    if (!recordKey) return;
    let cancelled = false;
    (async () => {
      setLoadingTimeline(true);
      try {
        const [tl, act] = await Promise.all([
          getBizTimeline(BIZ_KEY, recordKey),
          canActSalesApproval(BIZ_KEY, recordKey).catch(() => ({
            data: { canAct: false as boolean },
          })),
        ]);
        if (cancelled) return;
        let items = tl.data || [];
        if (isStaleTimeline(items, view?.submitTime || record?.submitTime)) {
          await batchStartImportProcesses({
            bizKey: BIZ_KEY,
            recordKeys: [recordKey],
            operatorName: user.nickname || user.username || '系统',
            notify: false,
          });
          if (cancelled) return;
          const [tl2, act2] = await Promise.all([
            getBizTimeline(BIZ_KEY, recordKey),
            canActSalesApproval(BIZ_KEY, recordKey).catch(() => ({
              data: { canAct: false as boolean },
            })),
          ]);
          if (cancelled) return;
          items = tl2.data || [];
          setApiTimeline(items);
          syncRuntimeFromAct(act2.data);
        } else {
          setApiTimeline(items);
          syncRuntimeFromAct(act.data);
        }
      } catch {
        if (!cancelled) {
          setApiTimeline([]);
          setCanAct(false);
        }
      } finally {
        if (!cancelled) setLoadingTimeline(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 打开/切换单据时刷新
  }, [open, recordKey]);

  // 无真实流程动态时不展示“合成”审批，避免新单看起来像已审过
  const timeline = apiTimeline;

  const applyProcessPatch = (data: Record<string, unknown> | undefined) => {
    if (!data) return;
    applyLocalPatch({
      processStatus: data.processStatus != null ? String(data.processStatus) : view?.processStatus,
      currentNode: data.currentNode != null ? String(data.currentNode) : view?.currentNode,
      currentHandler: data.currentHandler != null ? String(data.currentHandler) : view?.currentHandler,
    });
    setCanAct(false);
  };

  const handleApprove = async () => {
    if (!recordKey || !canAct) return;
    setActing(true);
    try {
      const res = await approveSalesApproval(BIZ_KEY, recordKey);
      message.success(String(res.data?.message || '已通过'));
      applyProcessPatch(res.data as Record<string, unknown>);
      const nextStatus = String(
        (res.data as Record<string, unknown> | undefined)?.processStatus ?? '',
      );
      // 审批通过：前端兜底写入成品销售台账（后端也会写）
      await pushApprovalToLedgerLocal(
        BIZ_KEY,
        { ...(view || record || {}), ...(res.data || {}) } as Record<string, unknown>,
        nextStatus,
        user.nickname || user.username,
      );
      await reloadSide();
    } catch {
      // interceptor
    } finally {
      setActing(false);
    }
  };

  const handleReject = async () => {
    if (!recordKey || !canAct) return;
    setActing(true);
    try {
      const res = await rejectSalesApproval(BIZ_KEY, recordKey);
      message.success(String(res.data?.message || '已驳回'));
      applyProcessPatch(res.data as Record<string, unknown>);
      await reloadSide();
    } catch {
      // interceptor
    } finally {
      setActing(false);
    }
  };

  const handleResubmit = async () => {
    if (!recordKey) return;
    setActing(true);
    try {
      const res = await resubmitSalesApproval(
        BIZ_KEY,
        recordKey,
        user.nickname || user.username || '销售员',
      );
      message.success(String(res.data?.message || '已重新提交'));
      applyProcessPatch({
        processStatus: '审批中',
        currentNode: '库管',
        currentHandler: '库管员',
        ...(res.data || {}),
      } as Record<string, unknown>);
      await reloadSide();
    } catch {
      // interceptor
    } finally {
      setActing(false);
    }
  };

  const r = view || record;
  const rejected = isRejectedStatus(r?.processStatus);

  const formPane = (
    <div style={{ paddingBottom: 24 }}>
      <Row gutter={24}>
        <Col xs={24} sm={8}>
          <FieldBlock label="编号">{display(r?.code)}</FieldBlock>
        </Col>
        <Col xs={24} sm={8}>
          <FieldBlock label="出货日期">{display(r?.deliveryDate)}</FieldBlock>
        </Col>
        <Col xs={24} sm={8}>
          <FieldBlock label="磅单号">{display(r?.poundNo)}</FieldBlock>
        </Col>
      </Row>
      <Row gutter={24}>
        <Col xs={24} sm={8}>
          <FieldBlock label="过磅同步日期">{display(r?.syncDate)}</FieldBlock>
        </Col>
        <Col xs={24} sm={8}>
          <FieldBlock label="车号">{display(r?.carNo)}</FieldBlock>
        </Col>
        <Col xs={24} sm={8}>
          <FieldBlock label="收货单位">{display(r?.receiver)}</FieldBlock>
        </Col>
      </Row>
      <Row gutter={24}>
        <Col xs={24} sm={8}>
          <FieldBlock label="仓库">{display(r?.warehouse)}</FieldBlock>
        </Col>
        <Col xs={24} sm={8}>
          <FieldBlock label="品名">
            {r?.productName ? (
              <Tag color={r.productNameColor || 'default'}>{r.productName}</Tag>
            ) : (
              '-'
            )}
          </FieldBlock>
        </Col>
        <Col xs={24} sm={8}>
          <FieldBlock label="型号">{display(r?.model)}</FieldBlock>
        </Col>
      </Row>
      <Row gutter={24}>
        <Col xs={12} sm={6}>
          <FieldBlock label="毛重">{num(r?.grossWeight)}</FieldBlock>
        </Col>
        <Col xs={12} sm={6}>
          <FieldBlock label="皮重">{num(r?.tareWeight)}</FieldBlock>
        </Col>
        <Col xs={12} sm={6}>
          <FieldBlock label="扣重">{num(r?.deductWeight)}</FieldBlock>
        </Col>
        <Col xs={12} sm={6}>
          <FieldBlock label="净重">{num(r?.netWeight)}</FieldBlock>
        </Col>
      </Row>
      <Row gutter={24}>
        <Col xs={12} sm={6}>
          <FieldBlock label="合同编号">{display(r?.contractNo)}</FieldBlock>
        </Col>
      </Row>
      <Row gutter={24}>
        <Col xs={12} sm={6}>
          <FieldBlock label="单价(RMB/吨含税)">{num(r?.unitPrice)}</FieldBlock>
        </Col>
        <Col xs={12} sm={6}>
          <FieldBlock label="总价(含税)">{num(r?.totalPrice)}</FieldBlock>
        </Col>
        <Col xs={12} sm={6}>
          <FieldBlock label="客户">{display(r?.customer)}</FieldBlock>
        </Col>
        <Col xs={12} sm={6}>
          <FieldBlock label="联系方式">{display(r?.contact)}</FieldBlock>
        </Col>
      </Row>
      <Row gutter={24}>
        <Col xs={24} sm={8}>
          <FieldBlock label="地址">{display(r?.address)}</FieldBlock>
        </Col>
        <Col xs={12} sm={8}>
          <FieldBlock label="回款情况">{display(r?.paymentStatus)}</FieldBlock>
        </Col>
        <Col xs={12} sm={8}>
          <FieldBlock label="出库吨重">{num(r?.outWeight)}</FieldBlock>
        </Col>
      </Row>
      <Row gutter={24}>
        <Col xs={12} sm={8}>
          <FieldBlock label="时间到账金额">{num(r?.timeAmount)}</FieldBlock>
        </Col>
        <Col xs={24} sm={16}>
          <FieldBlock label="情况说明">
            {display(r?.description || r?.remark)}
          </FieldBlock>
        </Col>
      </Row>
      <Row gutter={24}>
        <Col xs={24} sm={12}>
          <FieldBlock label="图片">
            <ImageStack urls={r?.image} />
          </FieldBlock>
        </Col>
        <Col xs={24} sm={12}>
          <FieldBlock label="附件">
            <ImageStack urls={r?.attachment} />
          </FieldBlock>
        </Col>
      </Row>
    </div>
  );

  const sidePane = (
    <div
      style={{
        width: isMobile ? '100%' : 300,
        flexShrink: 0,
        borderLeft: isMobile ? 'none' : '1px solid #f0f0f0',
        borderTop: isMobile ? '1px solid #f0f0f0' : 'none',
        padding: isMobile ? '12px 0 0' : '0 0 0 16px',
        display: 'flex',
        flexDirection: 'column',
        minHeight: isMobile ? 320 : 'calc(100vh - 160px)',
      }}
    >
      <div style={{ marginBottom: 10, fontSize: 12, color: '#8c8c8c', lineHeight: 1.8 }}>
        <div>提交人：{r?.submitter || '-'}</div>
        <div>提交时间：{r?.submitTime || '-'}</div>
        <div>更新时间：{r?.updateTime || '-'}</div>
        <div>流程状态：{statusTag(r?.processStatus)}</div>
        <div>当前节点：{r?.currentNode || '-'}</div>
        <div>当前负责人：{r?.currentHandler || '-'}</div>
        <div style={{ marginTop: 4, color: '#999' }}>
          当前登录：{user.nickname || user.username || '-'}
        </div>
      </div>

      <div style={{ marginBottom: 8 }}>
        <Space wrap size={8}>
          <Button size="small" icon={<PartitionOutlined />} onClick={() => setProcessOpen(true)}>
            流程图
          </Button>
          {canAct ? (
            <>
              <Button size="small" type="primary" loading={acting} onClick={() => void handleApprove()}>
                通过
              </Button>
              <Button size="small" danger loading={acting} onClick={() => void handleReject()}>
                驳回
              </Button>
            </>
          ) : null}
          {rejected && !canAct ? (
            <Button size="small" type="primary" loading={acting} onClick={() => void handleResubmit()}>
              重新提交
            </Button>
          ) : null}
        </Space>
      </div>

      <Tabs
        activeKey={tab}
        onChange={setTab}
        size="small"
        style={{ flex: 1 }}
        items={[
          {
            key: 'flow',
            label: '流程动态',
            children: loadingTimeline ? (
              <Spin />
            ) : timeline.length === 0 ? (
              <Empty description="暂无流程动态" image={Empty.PRESENTED_IMAGE_SIMPLE} />
            ) : (
              <div
                style={{
                  maxHeight: isMobile ? 280 : 'calc(100vh - 360px)',
                  overflow: 'auto',
                  paddingTop: 8,
                }}
              >
                <Timeline
                  items={[...timeline].reverse().map((item, idx) => {
                    const action = item.action || '';
                    const color =
                      action.includes('驳回') || action.includes('否决')
                        ? 'red'
                        : action.includes('同意') ||
                            action.includes('完成') ||
                            action.includes('发起') ||
                            action.includes('提交') ||
                            action.includes('抄送')
                          ? 'green'
                          : action.includes('处理')
                            ? 'blue'
                            : 'gray';
                    return {
                      key: String(item.id ?? `${item.nodeKey || item.nodeName}-${action}-${idx}`),
                      color,
                      content: (
                        <div>
                          <div style={{ fontWeight: 500, fontSize: 13 }}>
                            {item.nodeName}
                            {action ? ` · ${action}` : ''}
                          </div>
                          <div style={{ color: '#666', fontSize: 12 }}>
                            {item.operatorName && item.operatorName !== '-'
                              ? item.operatorName
                              : ''}
                            {item.createdAt ? `${item.operatorName && item.operatorName !== '-' ? ' · ' : ''}${item.createdAt}` : ''}
                          </div>
                        </div>
                      ),
                    };
                  })}
                />
              </div>
            ),
          },
          {
            key: 'meta',
            label: '数据日志',
            children: (
              <BizRecordSidePanel
                bizKey={BIZ_KEY}
                recordKey={recordKey || undefined}
                height={isMobile ? 280 : 'calc(100vh - 360px)'}
              />
            ),
          },
        ]}
      />
    </div>
  );

  const body = (
    <div
      style={{
        display: 'flex',
        flexDirection: isMobile || asPage ? 'column' : 'row',
        alignItems: 'stretch',
        height: asPage || isMobile ? 'auto' : 'calc(100vh - 120px)',
        overflow: asPage ? 'visible' : 'hidden',
      }}
    >
      <div
        style={{
          flex: 1,
          minWidth: 0,
          overflow: asPage ? 'visible' : 'auto',
          paddingRight: isMobile || asPage ? 0 : 8,
        }}
      >
        {formPane}
      </div>
      {sidePane}
    </div>
  );

  const processModal = (
    <FinishedProductApprovalProcessModal
      open={processOpen}
      onClose={() => setProcessOpen(false)}
      currentNode={r?.currentNode}
      processStatus={r?.processStatus}
    />
  );

  const toolbarExtra = (
    <Space wrap>
      <Button icon={<PartitionOutlined />} onClick={() => setProcessOpen(true)}>
        查看流程
      </Button>
      {canAct ? (
        <>
          <Button type="primary" loading={acting} onClick={() => void handleApprove()}>
            通过
          </Button>
          <Button danger loading={acting} onClick={() => void handleReject()}>
            驳回
          </Button>
        </>
      ) : null}
      {rejected && !canAct ? (
        <Button type="primary" loading={acting} onClick={() => void handleResubmit()}>
          重新提交
        </Button>
      ) : null}
    </Space>
  );

  if (asPage) {
    return (
      <div className="h5-detail-page">
        <div className="h5-detail-page__toolbar">{toolbarExtra}</div>
        {body}
        {processModal}
      </div>
    );
  }

  return (
    <Drawer
      title={r?.code || '成品销售审批单详情'}
      size={isMobile ? '100%' : '92vw'}
      styles={{
        body: { padding: isMobile ? 12 : '12px 16px 16px', overflow: 'hidden' },
        wrapper: { maxWidth: 1400 },
      }}
      open={open}
      onClose={onClose}
      destroyOnHidden
      extra={toolbarExtra}
    >
      {body}
      {processModal}
    </Drawer>
  );
}
