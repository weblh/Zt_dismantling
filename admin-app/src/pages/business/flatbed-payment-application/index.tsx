import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Card,
  Checkbox,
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
  getFlatbedPaymentOaDetail,
  listFlatbedPaidOptions,
  listFlatbedPayments,
  submitFlatbedPrepay,
  submitFlatbedTail,
} from '@/api/flatbed';

const FLOW_MAP: Record<string, { color: string; text: string }> = {
  unpaid: { color: 'default', text: '未付' },
  prepay_pending: { color: 'processing', text: '预付款审批中' },
  prepay_approved: { color: 'success', text: '预付款审批通过' },
  tail_pending: { color: 'processing', text: '尾款审批中' },
  tail_approved: { color: 'green', text: '尾款审批通过' },
  rejected: { color: 'error', text: '已驳回' },
  revoked: { color: 'default', text: '已撤销' },
};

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

export default function FlatbedPaymentApplicationPage() {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [paidOptions, setPaidOptions] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [tailOpen, setTailOpen] = useState(false);
  const [tailRecord, setTailRecord] = useState<Record<string, unknown> | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [form] = Form.useForm();
  const [tailForm] = Form.useForm();

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listFlatbedPayments();
      setRows(res.data || []);
    } catch {
      message.error('加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchPaid = useCallback(async () => {
    try {
      const res = await listFlatbedPaidOptions();
      setPaidOptions(res.data || []);
    } catch {
      setPaidOptions([]);
    }
  }, []);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const openPrepay = async () => {
    await fetchPaid();
    const user = getStoredUser();
    form.resetFields();
    form.setFieldsValue({
      isPrepay: true,
      paymentType: '其他付款',
      department: mapToIcbcDept(user.department),
    });
    setModalOpen(true);
  };

  const handlePrepay = async () => {
    try {
      const values = await form.validateFields();
      if (!values.isPrepay) {
        message.warning('须勾选「预付款/大板车」');
        return;
      }
      const user = getStoredUser();
      setSubmitting(true);
      await submitFlatbedPrepay({
        ...values,
        totalAmount: values.prepayAmount,
        operatorName: user.nickname || user.username || '系统',
      });
      message.success('已发起预付款钉钉 OA（工商银行）');
      setModalOpen(false);
      fetchList();
    } catch (e: unknown) {
      if (e && typeof e === 'object' && 'errorFields' in e) return;
      message.error(e instanceof Error ? e.message : '提交失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTail = async () => {
    if (!tailRecord?.dataId) return;
    try {
      const values = await tailForm.validateFields();
      const user = getStoredUser();
      setSubmitting(true);
      await submitFlatbedTail(String(tailRecord.dataId), {
        ...values,
        totalAmount: values.tailAmount,
        operatorName: user.nickname || user.username || '系统',
      });
      message.success('已发起尾款钉钉 OA（工商银行）');
      setTailOpen(false);
      fetchList();
    } catch (e: unknown) {
      if (e && typeof e === 'object' && 'errorFields' in e) return;
      message.error(e instanceof Error ? e.message : '提交失败');
    } finally {
      setSubmitting(false);
    }
  };

  const columns: ColumnsType<Record<string, unknown>> = useMemo(
    () => [
      { title: '单号', dataIndex: 'dataId', width: 180, ellipsis: true },
      { title: '关联结账', dataIndex: 'settlementDataId', width: 160, ellipsis: true },
      { title: '部门', dataIndex: 'department', width: 100 },
      { title: '预付金额', dataIndex: 'prepayAmount', width: 100, align: 'right' },
      { title: '尾款金额', dataIndex: 'tailAmount', width: 100, align: 'right' },
      {
        title: '付款流程审批状态',
        dataIndex: 'paymentFlowStatus',
        width: 140,
        render: (v: string) => {
          const m = FLOW_MAP[v] || { color: 'default', text: v || '-' };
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
            {record.paymentFlowStatus === 'prepay_approved' ? (
              <Button
                type="link"
                onClick={() => {
                  setTailRecord(record);
                  tailForm.resetFields();
                  setTailOpen(true);
                }}
              >
                发起尾款
              </Button>
            ) : null}
          </Space>
        ),
      },
    ],
    [tailForm],
  );

  return (
    <div className="page-container">
      <Card
        title="大板车业务结账付款申请"
        extra={
          <Space>
            <Button icon={<ReloadOutlined />} onClick={fetchList}>
              刷新
            </Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={openPrepay}>
              发起预付款
            </Button>
          </Space>
        }
      >
        <p style={{ color: '#666', marginBottom: 12 }}>
          仅可关联「已付款」的大板结账；须勾选预付款。预付款/尾款均走钉钉「资金使用申请（工商银行）」，不走系统内审批、不校验 1 万元。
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
        title="发起预付款（钉钉 OA）"
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={handlePrepay}
        confirmLoading={submitting}
        width={720}
        destroyOnClose
      >
        <Form form={form} layout="vertical">
          <Form.Item name="isPrepay" valuePropName="checked" rules={[{ required: true }]}>
            <Checkbox>预付款 / 大板车</Checkbox>
          </Form.Item>
          <Form.Item
            name="settlementDataId"
            label="关联已付款大板结账"
            rules={[{ required: true, message: '请选择结账单' }]}
          >
            <Select
              showSearch
              optionFilterProp="label"
              options={paidOptions.map((o) => ({
                value: String(o.dataId),
                label: `${o.dataId} · ${o.totalAmount || ''} · ${o.payeeName1 || o.department || ''}`,
              }))}
              placeholder={paidOptions.length ? '选择已付款结账' : '暂无已付款结账可选'}
            />
          </Form.Item>
          <Form.Item name="department" label="部门" rules={[{ required: true }]}>
            <Select options={ICBC_DEPT_OPTIONS} showSearch optionFilterProp="label" />
          </Form.Item>
          <Form.Item name="paymentReason" label="付款事由" rules={[{ required: true }]}>
            <Input.TextArea rows={2} />
          </Form.Item>
          <Form.Item name="prepayAmount" label="预付款金额" rules={[{ required: true }]}>
            <Input placeholder="人工填写" />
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
        </Form>
      </Modal>

      <Modal
        title="发起尾款（钉钉 OA）"
        open={tailOpen}
        onCancel={() => setTailOpen(false)}
        onOk={handleTail}
        confirmLoading={submitting}
        destroyOnClose
      >
        <Form form={tailForm} layout="vertical">
          <Form.Item name="tailAmount" label="尾款金额" rules={[{ required: true }]}>
            <Input placeholder="人工填写" />
          </Form.Item>
          <Form.Item name="paymentReason" label="付款事由">
            <Input.TextArea rows={2} placeholder="可覆盖原事由" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="付款申请详情"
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
                    load={() => getFlatbedPaymentOaDetail(String(detail.dataId || ''))}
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
