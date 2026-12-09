import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Card,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  message,
  Tabs,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import { getStoredUser } from '@/config/apps';
import DingTalkOaDetailPanel from '@/components/DingTalkOaDetailPanel';
import { LIST_TABLE_STICKY } from '@/hooks/useListTableConfig';
import {
  getFlatbedSettlementOaDetail,
  listFlatbedSettlements,
  markFlatbedSettlementPaid,
  submitFlatbedSettlement,
} from '@/api/flatbed';

const STATUS_MAP: Record<string, { color: string; text: string }> = {
  oa_pending: { color: 'processing', text: '审批中' },
  oa_approved: { color: 'success', text: '审批通过' },
  paid: { color: 'green', text: '已付款' },
  oa_rejected: { color: 'error', text: '已驳回' },
  oa_revoked: { color: 'default', text: '已撤销' },
};

/** 钉钉「资金使用申请（工商银行）」部门下拉，须与模板选项一致 */
const ICBC_DEPT_OPTIONS = [
  { value: '业务科', label: '业务科' },
  { value: '生产部', label: '生产部' },
  { value: '行政科', label: '行政科' },
  { value: '财务部', label: '财务部' },
  { value: '销售科', label: '销售科' },
];

const ICBC_PAY_TYPE_OPTIONS = [
  { value: '其他付款', label: '其他付款' },
  { value: '采购材料', label: '采购材料' },
  { value: '采购固定资产', label: '采购固定资产' },
  { value: '制造工费付款', label: '制造工费付款' },
  { value: '修理费备品备件', label: '修理费备品备件' },
  { value: '缴纳税费', label: '缴纳税费' },
  { value: '个人借款', label: '个人借款' },
  { value: '倒户', label: '倒户' },
];

function mapToIcbcDept(name?: string) {
  const s = (name || '').trim();
  if (!s) return '业务科';
  if (ICBC_DEPT_OPTIONS.some((o) => o.value === s)) return s;
  if (s.includes('业务')) return '业务科';
  if (s.includes('财务') || s.includes('财经')) return '财务部';
  if (s.includes('销售')) return '销售科';
  if (s.includes('行政') || s.includes('法务') || s.includes('IT') || s.includes('AI') || s.includes('外协')) {
    return '行政科';
  }
  if (
    s.includes('生产') ||
    s.includes('拆解') ||
    s.includes('查验') ||
    s.includes('维修') ||
    s.includes('安环') ||
    s.includes('塑料') ||
    s.includes('车队')
  ) {
    return '生产部';
  }
  return '业务科';
}

export default function FlatbedSettlementPage() {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [form] = Form.useForm();

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listFlatbedSettlements();
      setRows(res.data || []);
    } catch {
      message.error('加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      const user = getStoredUser();
      setSubmitting(true);
      await submitFlatbedSettlement({
        ...values,
        operatorName: user.nickname || user.username || '系统',
        submitter: user.nickname || user.username || '系统',
      });
      message.success('已提交钉钉「资金使用申请（工商银行）」');
      setModalOpen(false);
      form.resetFields();
      fetchList();
    } catch (e: unknown) {
      if (e && typeof e === 'object' && 'errorFields' in e) return;
      message.error(e instanceof Error ? e.message : '提交失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkPaid = async (record: Record<string, unknown>) => {
    const dataId = String(record.dataId || '');
    if (!dataId) return;
    try {
      await markFlatbedSettlementPaid(dataId);
      message.success('已标记已付款');
      fetchList();
    } catch (e: unknown) {
      message.error(e instanceof Error ? e.message : '操作失败');
    }
  };

  const columns: ColumnsType<Record<string, unknown>> = useMemo(
    () => [
      { title: '单号', dataIndex: 'dataId', width: 180, ellipsis: true },
      { title: '部门', dataIndex: 'department', width: 120 },
      { title: '付款事由', dataIndex: 'paymentReason', width: 160, ellipsis: true },
      { title: '总金额', dataIndex: 'totalAmount', width: 100, align: 'right' },
      { title: '付款类型', dataIndex: 'paymentType', width: 100 },
      { title: '收款单位', dataIndex: 'payeeName1', width: 140, ellipsis: true },
      {
        title: '结账流程状态',
        dataIndex: 'settlementFlowStatus',
        width: 120,
        render: (v: string) => {
          const m = STATUS_MAP[v] || { color: 'default', text: v || '-' };
          return <Tag color={m.color}>{m.text}</Tag>;
        },
      },
      {
        title: '操作',
        key: 'action',
        width: 220,
        fixed: 'right',
        render: (_, record) => (
          <Space>
            <Button
              type="link"
              onClick={() => {
                setDetail(record);
                setDetailOpen(true);
              }}
            >
              详情
            </Button>
            {record.settlementFlowStatus === 'oa_approved' ? (
              <Button type="link" onClick={() => handleMarkPaid(record)}>
                已付款
              </Button>
            ) : null}
          </Space>
        ),
      },
    ],
    [],
  );

  return (
    <div className="page-container">
      <Card
        title="大板车业务结账"
        extra={
          <Space>
            <Button icon={<ReloadOutlined />} onClick={fetchList}>
              刷新
            </Button>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => {
                const user = getStoredUser();
                form.resetFields();
                form.setFieldsValue({
                  department: mapToIcbcDept(user.department),
                  paymentType: '其他付款',
                });
                setModalOpen(true);
              }}
            >
              发起（钉钉OA）
            </Button>
          </Space>
        }
      >
        <p style={{ color: '#666', marginBottom: 12 }}>
          本系统录入，字段对齐「资金使用申请（工商银行）」；提交即发钉钉 OA。审批通过后财务点「已付款」，方可流入大板车业务结账付款申请。
        </p>
        <Table
          rowKey={(r) => String(r.dataId || r.id)}
          loading={loading}
          columns={columns}
          dataSource={rows}
          scroll={{ x: 1100 }}
          sticky={LIST_TABLE_STICKY}
          pagination={{ pageSize: 20, showTotal: (t) => `共 ${t} 条` }}
        />
      </Card>

      <Modal
        title="发起大板车业务结账（钉钉 OA）"
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={handleSubmit}
        confirmLoading={submitting}
        width={720}
        destroyOnClose
      >
        <Form form={form} layout="vertical" initialValues={{ paymentType: '其他付款', department: '业务科' }}>
          <Form.Item name="department" label="部门" rules={[{ required: true, message: '请选择部门' }]}>
            <Select options={ICBC_DEPT_OPTIONS} showSearch optionFilterProp="label" placeholder="部门" />
          </Form.Item>
          <Form.Item name="paymentReason" label="付款事由" rules={[{ required: true }]}>
            <Input.TextArea rows={3} placeholder="付款事由" />
          </Form.Item>
          <Form.Item name="totalAmount" label="总金额" rules={[{ required: true }]}>
            <Input placeholder="元" />
          </Form.Item>
          <Form.Item name="paymentType" label="付款类型">
            <Select options={ICBC_PAY_TYPE_OPTIONS} />
          </Form.Item>
          <Form.Item name="payeeName1" label="收款单位">
            <Input />
          </Form.Item>
          <Form.Item name="bankAccount1" label="收款账号">
            <Input />
          </Form.Item>
          <Form.Item name="bankName1" label="开户行">
            <Input />
          </Form.Item>
          <Form.Item name="plateNumber" label="车牌号（辅助）">
            <Input />
          </Form.Item>
          <Form.Item name="code" label="编号（辅助）">
            <Input />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="大板结账详情"
        open={detailOpen}
        onCancel={() => setDetailOpen(false)}
        footer={null}
        width={800}
        destroyOnClose
      >
        {detail ? (
          <Tabs
            items={[
              {
                key: 'base',
                label: '基本信息',
                children: (
                  <pre style={{ whiteSpace: 'pre-wrap' }}>{JSON.stringify(detail, null, 2)}</pre>
                ),
              },
              {
                key: 'oa',
                label: '钉钉审批',
                children: (
                  <DingTalkOaDetailPanel
                    open={detailOpen}
                    load={() => getFlatbedSettlementOaDetail(String(detail.dataId || ''))}
                  />
                ),
              },
            ]}
          />
        ) : null}
      </Modal>
    </div>
  );
}
