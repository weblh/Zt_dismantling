import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Drawer,
  Tabs,
  Timeline,
  Empty,
  Input,
  Button,
  Space,
  Tag,
  Image,
  message,
  Spin,
  Table,
  Row,
  Col,
} from 'antd';
import { PrinterOutlined, PartitionOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { useIsMobile } from '@/hooks/useIsMobile';
import { getStoredUser } from '@/config/apps';
import {
  addPaymentComment,
  approvePaymentApplication,
  getPaymentComments,
  getPaymentDataLogs,
  getPaymentTimeline,
  rejectPaymentApplication,
  type DataLogItem,
  type ProcessTimelineItem,
  type RecordComment,
} from '@/api/paymentApplication';
import PaymentProcessAnalysisModal from '@/components/PaymentProcessAnalysisModal';
import { printPaymentApplication } from '@/utils/printPaymentApplication';
import { matchesUserName } from '@/pages/workbench/mapFlowItem';
import { isProcessingStatus } from '@/pages/workbench/types';

function resolveLocalImage(url?: string): string {
  if (!url) return '';
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  if (url.startsWith('/images/')) {
    return `${base}${url}`;
  }
  return url.startsWith('/') ? `${base}${url}` : url;
}

function ImageStack({ urls }: { urls?: string[] | string }) {
  const list = (Array.isArray(urls) ? urls : urls ? [urls] : [])
    .map((u) => resolveLocalImage(String(u)))
    .filter(Boolean);
  if (list.length === 0) {
    return <span style={{ color: '#999' }}>-</span>;
  }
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

function accountLabel(v?: string) {
  if (v === 'big' || v === '大账户') return '大账户';
  if (v === 'small' || v === '小账户') return '小账户';
  return v || '-';
}

function methodLabel(v?: string) {
  const map: Record<string, string> = { cash: '现金', bank: '电汇', transfer: '承兑' };
  return map[v || ''] || v || '-';
}

function FieldBlock({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ color: '#8c8c8c', fontSize: 12, marginBottom: 4 }}>{label}</div>
      <div style={{ color: '#262626', fontSize: 14, minHeight: 22 }}>{children}</div>
    </div>
  );
}

export interface PaymentDetailLine {
  key?: number;
  serialNo?: number;
  vehicleVin?: string;
  overweightDate?: string;
  plateNo?: string;
  vehicleType?: string;
  vehicleModel?: string;
  supplier?: string;
  salesman?: string;
  returnLocation?: string;
  tonnage?: string;
  iron?: string;
  aluminum?: string;
  ternary?: string;
  battery?: string;
  kgDiff?: string;
  deductNetWeight?: string;
  deductBattery?: string;
  goodCondition?: string;
  deductTwoBox?: string;
  deductBreadBox?: string;
  deductIronRing?: string;
  deductDiesel?: string;
  selfDelivery?: string;
  deductSmallParts?: string;
  unitPrice?: string;
  totalPrice?: string;
  remark?: string;
}

export interface PaymentDetailRecord {
  id: number;
  dataId?: string;
  date?: string;
  applicant?: string;
  department?: string;
  paymentReason?: string;
  images?: string[] | string;
  image?: string;
  paymentReceipt?: string[] | string;
  processStatus?: string;
  currentNode?: string;
  currentHandler?: string;
  submitter?: string;
  submitTime?: string;
  updateTime?: string;
  details?: PaymentDetailLine[];
  totalAmount?: string;
  totalAmountCapital?: string;
  vehicleCount?: number;
  totalTonnage?: string;
  paymentAccount?: string;
  paymentMethod?: string;
  payeeName1?: string;
  payeeAccount1?: string;
  bankName1?: string;
  bankAccount1?: string;
  payeeName2?: string;
  payeeAccount2?: string;
  bankName2?: string;
  bankAccount2?: string;
  attachments?: string[];
  attachment?: string;
  [key: string]: unknown;
}

interface Props {
  open: boolean;
  record: PaymentDetailRecord | null;
  onClose: () => void;
  autoShowProcess?: boolean;
  /** H5 二级详情页：不套 Drawer，直接页面内嵌 */
  asPage?: boolean;
  onProcessUpdated?: (patch: {
    dataId?: string;
    processStatus?: string;
    currentNode?: string;
    currentHandler?: string;
  }) => void;
}

const detailColumns: ColumnsType<PaymentDetailLine> = [
  { title: '序号', dataIndex: 'serialNo', width: 56, fixed: 'left' },
  { title: '编号', dataIndex: 'vehicleVin', width: 90 },
  { title: '过磅日期', dataIndex: 'overweightDate', width: 110 },
  { title: '车牌号', dataIndex: 'plateNo', width: 100 },
  { title: '车辆类型', dataIndex: 'vehicleType', width: 90 },
  { title: '车辆型号', dataIndex: 'vehicleModel', width: 90 },
  { title: '供应商', dataIndex: 'supplier', width: 100 },
  { title: '业务员', dataIndex: 'salesman', width: 80 },
  { title: '回车地', dataIndex: 'returnLocation', width: 80 },
  { title: '吨位', dataIndex: 'tonnage', width: 70 },
  { title: '单价', dataIndex: 'unitPrice', width: 80 },
  { title: '总价', dataIndex: 'totalPrice', width: 80 },
  { title: '备注', dataIndex: 'remark', width: 100, ellipsis: true },
];

export default function PaymentDetailDrawer({
  open,
  record,
  onClose,
  autoShowProcess,
  asPage,
  onProcessUpdated,
}: Props) {
  const isMobile = useIsMobile();
  const [tab, setTab] = useState('flow');
  const [loading, setLoading] = useState(false);
  const [timeline, setTimeline] = useState<ProcessTimelineItem[]>([]);
  const [logs, setLogs] = useState<DataLogItem[]>([]);
  const [comments, setComments] = useState<RecordComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [posting, setPosting] = useState(false);
  const [acting, setActing] = useState(false);
  const [processOpen, setProcessOpen] = useState(false);
  const [view, setView] = useState<PaymentDetailRecord | null>(record);

  useEffect(() => {
    setView(record);
  }, [record]);

  const recordKey = view?.dataId || (view?.id != null ? String(view.id) : '');
  const storedUser = getStoredUser();
  const userNames = [storedUser.nickname, storedUser.username]
    .map((s) => (s || '').trim())
    .filter(Boolean);
  const canAct =
    !!recordKey &&
    !!view &&
    isProcessingStatus(String(view.processStatus || '')) &&
    matchesUserName(String(view.currentHandler || ''), userNames);

  const detailRows = useMemo(() => {
    const list = Array.isArray(view?.details) ? view!.details! : [];
    return list.map((d, i) => ({
      ...d,
      key: d.key || i + 1,
      serialNo: d.serialNo || i + 1,
    }));
  }, [view]);

  const displayTimeline = useMemo(() => {
    if (timeline.length > 0) return timeline;
    if (!view) return [];
    const items: ProcessTimelineItem[] = [];
    if (view.submitter || view.submitTime) {
      items.push({
        id: 0,
        recordKey: recordKey || '',
        nodeKey: 'start',
        nodeName: '流程发起节点',
        action: '提交申请',
        operatorName: view.submitter || view.applicant || '-',
        remark: '简道云同步 / 本地记录',
        createdAt: view.submitTime || '',
      });
    }
    if (view.currentNode) {
      items.push({
        id: 1,
        recordKey: recordKey || '',
        nodeKey: 'current',
        nodeName: view.currentNode,
        action:
          view.processStatus === 'completed'
            ? '流转完成'
            : view.processStatus === 'rejected'
              ? '已驳回'
              : '处理中',
        operatorName: view.currentHandler || '-',
        remark: '',
        createdAt: view.updateTime || '',
      });
    }
    return items;
  }, [timeline, view, recordKey]);

  const loadSide = async () => {
    if (!recordKey) return;
    setLoading(true);
    try {
      const [t, l, c] = await Promise.all([
        getPaymentTimeline(recordKey),
        getPaymentDataLogs(recordKey),
        getPaymentComments(recordKey),
      ]);
      setTimeline(t.data || []);
      setLogs(l.data || []);
      setComments(c.data || []);
    } catch {
      setTimeline([]);
      setLogs([]);
      setComments([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && recordKey) {
      setTab('flow');
      setCommentText('');
      loadSide();
      if (autoShowProcess) setProcessOpen(true);
    } else {
      setProcessOpen(false);
    }
  }, [open, recordKey, autoShowProcess]);

  const handlePostComment = async () => {
    const text = commentText.trim();
    if (!text) {
      message.warning('请输入评论内容');
      return;
    }
    if (!recordKey) return;
    setPosting(true);
    try {
      const user = getStoredUser();
      await addPaymentComment(recordKey, text, user.nickname || user.username || '系统');
      setCommentText('');
      message.success('评论已发表');
      const res = await getPaymentComments(recordKey);
      setComments(res.data || []);
    } catch {
      // interceptor
    } finally {
      setPosting(false);
    }
  };

  const statusTag =
    view?.processStatus === 'completed' ? (
      <Tag color="green">流转完成</Tag>
    ) : view?.processStatus === 'rejected' ? (
      <Tag color="red">已驳回</Tag>
    ) : (
      <Tag color="orange">处理中</Tag>
    );

  const applyProcessPatch = (data: Record<string, unknown> | undefined) => {
    if (!data || !view) return;
    const patch = {
      dataId: data.dataId ? String(data.dataId) : view.dataId,
      processStatus: data.processStatus != null ? String(data.processStatus) : view.processStatus,
      currentNode: data.currentNode != null ? String(data.currentNode) : view.currentNode,
      currentHandler: data.currentHandler != null ? String(data.currentHandler) : view.currentHandler,
    };
    setView({ ...view, ...patch });
    onProcessUpdated?.(patch);
  };

  const handleApprove = async () => {
    if (!recordKey || !canAct) return;
    setActing(true);
    try {
      const res = await approvePaymentApplication(recordKey);
      message.success(String(res.data?.message || '已通过'));
      applyProcessPatch(res.data);
      await loadSide();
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
      const res = await rejectPaymentApplication(recordKey);
      message.success(String(res.data?.message || '已驳回'));
      applyProcessPatch(res.data);
      await loadSide();
    } catch {
      // interceptor
    } finally {
      setActing(false);
    }
  };

  const handlePrint = () => {
    if (!view) return;
    try {
      printPaymentApplication(view as Parameters<typeof printPaymentApplication>[0]);
    } catch (e) {
      message.error(e instanceof Error ? e.message : '打印失败');
    }
  };

  const formPane = (
    <div style={{ padding: isMobile ? '0 4px 16px' : '0 20px 16px 4px' }}>
      <Row gutter={24}>
        <Col xs={24} sm={8}>
          <FieldBlock label="日期">{display(record?.date)}</FieldBlock>
        </Col>
        <Col xs={24} sm={8}>
          <FieldBlock label="申请人">
            <span style={{ color: '#1677ff' }}>{display(record?.applicant)}</span>
          </FieldBlock>
        </Col>
        <Col xs={24} sm={8}>
          <FieldBlock label="部门单选">
            <span style={{ color: '#1677ff' }}>{display(record?.department)}</span>
          </FieldBlock>
        </Col>
      </Row>

      <div style={{ margin: '4px 0 10px', fontWeight: 500, color: '#595959' }}>付款明细</div>
      <Table
        rowKey="key"
        size="small"
        bordered
        pagination={false}
        scroll={{ x: 1200 }}
        columns={detailColumns}
        dataSource={detailRows}
        locale={{ emptyText: '暂无付款明细' }}
        style={{ marginBottom: 16 }}
      />

      <Row gutter={24}>
        <Col xs={24} sm={6}>
          <FieldBlock label="合计金额(小写)">{display(record?.totalAmount)}</FieldBlock>
        </Col>
        <Col xs={24} sm={10}>
          <FieldBlock label="合计金额(大写)">{display(record?.totalAmountCapital)}</FieldBlock>
        </Col>
        <Col xs={12} sm={4}>
          <FieldBlock label="车辆数量">{display(record?.vehicleCount)}</FieldBlock>
        </Col>
        <Col xs={12} sm={4}>
          <FieldBlock label="总吨位">{display(record?.totalTonnage)}</FieldBlock>
        </Col>
      </Row>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          margin: '8px 0 14px',
          color: '#faad14',
          fontWeight: 500,
        }}
      >
        付款信息
        <div style={{ flex: 1, height: 1, background: '#ffe58f' }} />
      </div>

      <Row gutter={24}>
        <Col xs={24} sm={6}>
          <FieldBlock label="付款账户">
            {record?.paymentAccount ? (
              <Tag color="gold">{accountLabel(record.paymentAccount)}</Tag>
            ) : (
              '-'
            )}
          </FieldBlock>
        </Col>
        <Col xs={24} sm={6}>
          <FieldBlock label="付款方式">
            {record?.paymentMethod ? (
              <Tag color="gold">{methodLabel(record.paymentMethod)}</Tag>
            ) : (
              '-'
            )}
          </FieldBlock>
        </Col>
        <Col xs={24} sm={6}>
          <FieldBlock label="收款单位1">{display(record?.payeeName1)}</FieldBlock>
        </Col>
        <Col xs={24} sm={6}>
          <FieldBlock label="收款账号1">{display(record?.payeeAccount1)}</FieldBlock>
        </Col>
      </Row>

      <Row gutter={24}>
        <Col xs={24} sm={6}>
          <FieldBlock label="开户行1">{display(record?.bankName1)}</FieldBlock>
        </Col>
        <Col xs={24} sm={6}>
          <FieldBlock label="银行账号1">{display(record?.bankAccount1)}</FieldBlock>
        </Col>
        <Col xs={24} sm={6}>
          <FieldBlock label="图片">
            <ImageStack urls={record?.images?.length ? record.images : record?.image} />
          </FieldBlock>
        </Col>
        <Col xs={24} sm={6}>
          <FieldBlock label="付款回执单">
            <ImageStack urls={record?.paymentReceipt} />
          </FieldBlock>
        </Col>
      </Row>

      <Row gutter={24}>
        <Col span={24}>
          <FieldBlock label="付款事由">{display(record?.paymentReason)}</FieldBlock>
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
        <div>提交人：{view?.submitter || '-'}</div>
        <div>提交时间：{view?.submitTime || '-'}</div>
        <div>更新时间：{view?.updateTime || '-'}</div>
        <div>流程状态：{statusTag}</div>
        <div>当前节点：{view?.currentNode || '-'}</div>
        <div>当前负责人：{view?.currentHandler || '-'}</div>
      </div>

      <div style={{ marginBottom: 8, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <Button size="small" icon={<PartitionOutlined />} onClick={() => setProcessOpen(true)}>
          流程图
        </Button>
        {canAct ? (
          <>
            <Button size="small" type="primary" loading={acting} onClick={handleApprove}>
              通过
            </Button>
            <Button size="small" danger loading={acting} onClick={handleReject}>
              驳回
            </Button>
          </>
        ) : null}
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
            children: loading ? (
              <Spin />
            ) : displayTimeline.length === 0 ? (
              <Empty description="暂无流程动态" image={Empty.PRESENTED_IMAGE_SIMPLE} />
            ) : (
              <div style={{ maxHeight: isMobile ? 280 : 'calc(100vh - 360px)', overflow: 'auto', paddingTop: 8 }}>
                <Timeline
                  items={[...displayTimeline].reverse().map((item) => ({
                    color:
                      item.action?.includes('驳回') || item.action?.includes('否决')
                        ? 'red'
                        : item.action?.includes('同意') || item.action?.includes('完成')
                          ? 'green'
                          : 'blue',
                    children: (
                      <div>
                        <div style={{ fontWeight: 500, fontSize: 13 }}>
                          {item.nodeName || item.nodeKey}
                          {item.action ? ` · ${item.action}` : ''}
                        </div>
                        <div style={{ color: '#666', fontSize: 12 }}>
                          {item.operatorName || '-'} · {item.createdAt || ''}
                        </div>
                        {item.remark ? (
                          <div style={{ color: '#888', fontSize: 12 }}>{item.remark}</div>
                        ) : null}
                      </div>
                    ),
                  }))}
                />
              </div>
            ),
          },
          {
            key: 'logs',
            label: '数据日志',
            children: loading ? (
              <Spin />
            ) : logs.length === 0 ? (
              <Empty description="暂无数据日志" image={Empty.PRESENTED_IMAGE_SIMPLE} />
            ) : (
              <div style={{ maxHeight: isMobile ? 280 : 'calc(100vh - 360px)', overflow: 'auto', paddingTop: 8 }}>
                <Timeline
                  items={logs.map((item) => ({
                    children: (
                      <div>
                        <div style={{ fontWeight: 500, fontSize: 13 }}>
                          {item.operatorName || '-'} · {item.action || '变更'}
                        </div>
                        <div style={{ color: '#666', fontSize: 12 }}>{item.createdAt || ''}</div>
                        <div style={{ color: '#888', fontSize: 12 }}>{item.summary || ''}</div>
                      </div>
                    ),
                  }))}
                />
              </div>
            ),
          },
          {
            key: 'comments',
            label: '评论',
            children: (
              <div style={{ display: 'flex', flexDirection: 'column', minHeight: 240 }}>
                <div style={{ flex: 1, marginBottom: 12, maxHeight: 220, overflow: 'auto' }}>
                  {loading ? (
                    <Spin />
                  ) : comments.length === 0 ? (
                    <Empty description="暂无评论" image={Empty.PRESENTED_IMAGE_SIMPLE} />
                  ) : (
                    <Timeline
                      items={comments.map((c) => ({
                        children: (
                          <div>
                            <div style={{ fontWeight: 500, fontSize: 13 }}>
                              {c.authorName || '-'} · {c.createdAt || ''}
                            </div>
                            <div style={{ marginTop: 4 }}>{c.content}</div>
                          </div>
                        ),
                      }))}
                    />
                  )}
                </div>
                <Space.Compact style={{ width: '100%' }}>
                  <Input
                    placeholder="发表评论"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    onPressEnter={handlePostComment}
                  />
                  <Button type="primary" loading={posting} onClick={handlePostComment}>
                    发送
                  </Button>
                </Space.Compact>
              </div>
            ),
          },
        ]}
      />
    </div>
  );

  const actionBar = (
    <Space wrap>
      {canAct ? (
        <>
          <Button type="primary" loading={acting} onClick={handleApprove}>
            通过
          </Button>
          <Button danger loading={acting} onClick={handleReject}>
            驳回
          </Button>
        </>
      ) : null}
      <Button icon={<PartitionOutlined />} onClick={() => setProcessOpen(true)}>
        查看流程
      </Button>
      <Button type="primary" icon={<PrinterOutlined />} onClick={handlePrint}>
        打印
      </Button>
    </Space>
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
    <PaymentProcessAnalysisModal
      open={processOpen}
      onClose={() => setProcessOpen(false)}
      currentNode={view?.currentNode}
      processStatus={view?.processStatus}
    />
  );

  if (asPage) {
    return (
      <div className="h5-detail-page">
        <div className="h5-detail-page__toolbar">{actionBar}</div>
        {body}
        {processModal}
      </div>
    );
  }

  return (
    <Drawer
      title={view?.date || '付款申请详情'}
      width={isMobile ? '100%' : '92vw'}
      styles={{
        body: { padding: isMobile ? 12 : '12px 16px 16px', overflow: 'hidden' },
        wrapper: { maxWidth: 1400 },
      }}
      open={open}
      onClose={onClose}
      destroyOnClose
      extra={actionBar}
    >
      {body}
      {processModal}
    </Drawer>
  );
}

export { resolveLocalImage, ImageStack };
