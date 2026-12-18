import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Form,
  Input,
  Modal,
  Radio,
  Space,
  Tag,
  message,
} from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { useLocation, useNavigate } from 'react-router-dom';
import { submitPaymentApplication } from '@/api/paymentApplication';
import { getJdyBusinessData } from '@/api/jdy';
import DictSelect from '@/components/DictSelect';
import { getStoredUser } from '@/config/apps';
import { createBasicDictItem } from '@/utils/basicDictOps';
import {
  createPayee,
  findPayeeBySelectValue,
  payeeSelectValue,
} from '@/utils/payeeStore';
import {
  addLocalBizRow,
  flushBizLocalServerSync,
  formatBizDateTime,
  getLocalBizRows,
  hydrateLocalBizRowsFromServer,
  mergeLocalRemoteRows,
} from '@/utils/localBizStore';
import H5FormPage from '@app/components/H5FormPage';
import { h5BackToList, h5OpenDetail } from '@app/utils/h5Nav';
import {
  hasSettlementUnitPrice,
  isSettlementSettled,
  markLocalSettlementsSettled,
  settlementRowToPaymentDetail,
  summarizePaymentDetails,
  type H5PaymentDetailItem,
  type H5SettlementPickRow,
} from '@app/utils/h5PaymentFromSettlement';

const LIST = '/business/payment-application';
const BIZ_KEY = 'payment-application';

type LocState = {
  tabTitle?: string;
  settlementIds?: Array<string | number>;
};

type PaymentAppRow = {
  id: number;
  dataId?: string;
  date: string;
  applicant: string;
  department: string;
  details: H5PaymentDetailItem[];
  totalAmount: string;
  totalAmountCapital: string;
  vehicleCount: number;
  totalTonnage: string;
  paymentAccount: string;
  paymentMethod: string;
  payeeName1: string;
  payeeAccount1: string;
  bankName1: string;
  bankAccount1: string;
  payeeName2: string;
  payeeAccount2: string;
  bankName2: string;
  bankAccount2: string;
  paymentReason: string;
  processStatus: string;
  currentNode: string;
  currentHandler: string;
  image: string;
  images: string[];
  attachment: string;
  paymentReceipt: string[];
  submitter: string;
  submitTime: string;
  updateTime: string;
  operatorName: string;
  branch?: string;
  dingtalkProcessInstanceId?: string;
};

function payeeUnitOnly(selected?: string) {
  const raw = (selected || '').trim();
  const i = raw.indexOf('|');
  return i > 0 ? raw.slice(0, i) : raw;
}

async function loadUnsettledSettlements(): Promise<H5SettlementPickRow[]> {
  let rows: H5SettlementPickRow[] = [];
  try {
    const filters = JSON.stringify([
      { field: 'settlementStatus', op: 'eq', value: 'unsettled' },
    ]);
    const res = await getJdyBusinessData('settlement', {
      pageNo: 1,
      pageSize: 100,
      filters,
    });
    rows = (res.data?.records || []) as H5SettlementPickRow[];
    const total = res.data?.total || rows.length;
    const pages = Math.min(Math.ceil(total / 100), 10);
    for (let p = 2; p <= pages; p++) {
      const more = await getJdyBusinessData('settlement', {
        pageNo: p,
        pageSize: 100,
        filters,
      });
      rows = mergeLocalRemoteRows(
        rows as { id: number | string }[],
        (more.data?.records || []) as { id: number | string }[],
      ) as H5SettlementPickRow[];
    }
  } catch {
    await hydrateLocalBizRowsFromServer<H5SettlementPickRow>('settlement');
    rows = getLocalBizRows<H5SettlementPickRow>('settlement');
  }
  const local = getLocalBizRows<H5SettlementPickRow>('settlement');
  rows = mergeLocalRemoteRows(
    local as { id: number | string }[],
    rows as { id: number | string }[],
  ) as H5SettlementPickRow[];
  return rows.filter((r) => !isSettlementSettled(r.settlementStatus) && hasSettlementUnitPrice(r));
}

export default function H5PaymentApplicationFormPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state || {}) as LocState;
  const [form] = Form.useForm();
  const [details, setDetails] = useState<H5PaymentDetailItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [pickerRows, setPickerRows] = useState<H5SettlementPickRow[]>([]);
  const [pickerSelected, setPickerSelected] = useState<number[]>([]);
  const [pickerSupplierKw, setPickerSupplierKw] = useState('');
  const [payeeRefreshToken, setPayeeRefreshToken] = useState(0);
  const [payeeModalOpen, setPayeeModalOpen] = useState(false);
  const [payeeSaving, setPayeeSaving] = useState(false);
  const [payeeForm] = Form.useForm();

  const summary = useMemo(() => summarizePaymentDetails(details), [details]);
  const totalAmountNum = Number(String(summary.totalAmount || '').replace(/,/g, '') || 0);
  const needDingtalkOa = Number.isFinite(totalAmountNum) && totalAmountNum >= 10000;

  useEffect(() => {
    const user = getStoredUser();
    form.setFieldsValue({
      date: new Date().toISOString().slice(0, 10),
      applicant: user.nickname || user.username || '',
      department: '业务部',
      paymentAccount: 'big',
      paymentMethod: 'cash',
    });
  }, [form]);

  useEffect(() => {
    const ids = (state.settlementIds || []).map(String).filter(Boolean);
    if (!ids.length) return;
    let cancelled = false;
    (async () => {
      const unsettled = await loadUnsettledSettlements();
      if (cancelled) return;
      const idSet = new Set(ids);
      const picked = unsettled.filter(
        (r) => idSet.has(String(r.id)) || (r.dataId != null && idSet.has(String(r.dataId))),
      );
      if (!picked.length) {
        message.warning('所选结账不在「未结账且已填单价」范围内，请重新选择');
        return;
      }
      setDetails(picked.map((r, i) => settlementRowToPaymentDetail(r, i + 1)));
    })();
    return () => {
      cancelled = true;
    };
    // 仅首次按路由 state 预填
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openPicker = async () => {
    setPickerOpen(true);
    setPickerLoading(true);
    setPickerSelected([]);
    setPickerSupplierKw('');
    try {
      const rows = await loadUnsettledSettlements();
      const used = new Set(
        details.flatMap((d) => [d.settlementId, d.settlementDataId].filter(Boolean).map(String)),
      );
      setPickerRows(
        rows.filter(
          (r) => !used.has(String(r.id)) && !(r.dataId != null && used.has(String(r.dataId))),
        ),
      );
    } catch {
      message.error('加载未结账数据失败');
      setPickerRows([]);
    } finally {
      setPickerLoading(false);
    }
  };

  const filteredPickerRows = useMemo(() => {
    const kw = pickerSupplierKw.trim().toLowerCase();
    if (!kw) return pickerRows;
    return pickerRows.filter((r) => {
      const supplier = String(r.supplier || '').toLowerCase();
      const plate = String(r.plateNumber || '').toLowerCase();
      const code = String(r.code || '').toLowerCase();
      return supplier.includes(kw) || plate.includes(kw) || code.includes(kw);
    });
  }, [pickerRows, pickerSupplierKw]);

  const pickerGroups = useMemo(() => {
    const map = new Map<string, H5SettlementPickRow[]>();
    for (const r of filteredPickerRows) {
      const key = String(r.supplier || '').trim() || '（未填供应商）';
      const list = map.get(key) || [];
      list.push(r);
      map.set(key, list);
    }
    return Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'zh'));
  }, [filteredPickerRows]);

  const selectSupplierAll = (rows: H5SettlementPickRow[]) => {
    const ids = rows.map((r) => r.id);
    setPickerSelected((prev) => Array.from(new Set([...prev, ...ids])));
  };

  const confirmPicker = () => {
    if (!pickerSelected.length) {
      message.warning('请勾选未结账数据');
      return;
    }
    const idSet = new Set(pickerSelected);
    const added = pickerRows
      .filter((r) => idSet.has(r.id))
      .map((r, i) => settlementRowToPaymentDetail(r, details.length + i + 1));
    setDetails((prev) =>
      [...prev, ...added].map((d, i) => ({ ...d, serialNo: i + 1, key: d.key || Date.now() + i })),
    );
    setPickerOpen(false);
  };

  const removeDetail = (key: number) => {
    setDetails((prev) =>
      prev.filter((d) => d.key !== key).map((d, i) => ({ ...d, serialNo: i + 1 })),
    );
  };

  const fillPayeeBank = (selected: string) => {
    const payee = findPayeeBySelectValue(selected);
    if (!payee) return;
    form.setFieldsValue({
      payeeAccount1: payee.payeeAccount,
      bankName1: payee.openingBank,
      bankAccount1: payee.payeeAccount,
    });
  };

  const handleCreatePayee = async () => {
    try {
      const values = await payeeForm.validateFields();
      const payeeUnit = String(values.payeeUnit || '').trim();
      const payeeAccount = String(values.payeeAccount || '').trim();
      const openingBank = String(values.openingBank || '').trim();
      const bankCode = String(values.bankCode || '').trim();
      setPayeeSaving(true);
      const itemValue = payeeSelectValue({ payeeUnit, payeeAccount });
      const extra = {
        payeeAccount,
        openingBank,
        bankCode,
        收款账号: payeeAccount,
        开户行: openingBank,
        银行行号: bankCode,
      };
      try {
        await createBasicDictItem('payee-info', payeeUnit, { itemValue, extra });
      } catch {
        createPayee({ payeeUnit, payeeAccount, openingBank, bankCode });
        message.warning('已保存到本机，同步服务器失败');
      }
      setPayeeRefreshToken((t) => t + 1);
      form.setFieldsValue({
        payeeName1: itemValue,
        payeeAccount1: payeeAccount,
        bankName1: openingBank,
        bankAccount1: payeeAccount,
      });
      setPayeeModalOpen(false);
      payeeForm.resetFields();
      message.success('收款人已添加');
    } catch {
      // validate
    } finally {
      setPayeeSaving(false);
    }
  };

  const handleSubmit = async () => {
    try {
      if (!details.length) {
        message.warning('请先选择未结账且已填单价的结账数据');
        return;
      }
      const values = await form.validateFields();
      setSubmitting(true);
      const user = getStoredUser();
      const now = formatBizDateTime();
      const sum = summarizePaymentDetails(details);
      const payload = {
        date: values.date || new Date().toISOString().slice(0, 10),
        applicant: values.applicant || '',
        department: '业务部',
        details,
        totalAmount: sum.totalAmount,
        totalAmountCapital: sum.totalAmountCapital,
        vehicleCount: sum.vehicleCount,
        totalTonnage: sum.totalTonnage,
        paymentAccount: values.paymentAccount || 'big',
        paymentMethod: values.paymentMethod || 'cash',
        payeeName1: payeeUnitOnly(values.payeeName1),
        payeeAccount1: values.payeeAccount1 || '',
        bankName1: values.bankName1 || '',
        bankAccount1: values.bankAccount1 || '',
        payeeName2: '',
        payeeAccount2: '',
        bankName2: '',
        bankAccount2: '',
        paymentReason: values.paymentReason || '',
        processStatus: 'processing',
        currentNode: '流程发起节点',
        currentHandler: '',
        image: '',
        images: [] as string[],
        attachment: '',
        paymentReceipt: [] as string[],
        submitter: user.nickname || user.username || '系统',
        submitTime: now,
        updateTime: now,
        operatorName: user.nickname || user.username || '系统',
      };

      let dataId: string | undefined;
      let processStatus = 'processing';
      let currentNode = '财务审核';
      let currentHandler = '';
      let branch: string | undefined;
      let dingtalkProcessInstanceId: string | undefined;
      try {
        const res = await submitPaymentApplication(payload);
        dataId = res.data?.dataId ? String(res.data.dataId) : undefined;
        processStatus = String(res.data?.processStatus || 'processing');
        currentNode = String(res.data?.currentNode || '财务审核');
        currentHandler = String(res.data?.currentHandler || '');
        branch = res.data?.branch ? String(res.data.branch) : undefined;
        dingtalkProcessInstanceId = res.data?.dingtalkProcessInstanceId
          ? String(res.data.dingtalkProcessInstanceId)
          : undefined;
        message.success(String(res.data?.message || '结账提交成功'));
        if (dingtalkProcessInstanceId) {
          message.info(`钉钉OA实例：${dingtalkProcessInstanceId}`);
        }
        await markLocalSettlementsSettled(details);
      } catch {
        message.warning('提交失败，已先保存到本地');
      }

      const saved = addLocalBizRow<PaymentAppRow>(BIZ_KEY, {
        ...payload,
        dataId,
        processStatus,
        currentNode,
        currentHandler,
        branch,
        dingtalkProcessInstanceId,
      });
      const synced = await flushBizLocalServerSync(BIZ_KEY, [saved]);
      if (!synced) {
        message.warning('已保存在本机，但同步服务器失败，其他端暂时看不到，请检查网络后重试');
      }
      h5OpenDetail(navigate, LIST, saved.dataId || saved.id, {
        title: '付款申请详情',
        record: saved as unknown as Record<string, unknown>,
      });
    } catch {
      // validate
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <H5FormPage
      submitText={needDingtalkOa ? '提交钉钉OA结账' : '结账提交'}
      submitting={submitting}
      onSubmit={() => void handleSubmit()}
      onCancel={() => h5BackToList(navigate, LIST)}
    >
      <div className="h5-tip" style={{ marginBottom: 12 }}>
        选择「未结账且已填单价」的散户结账，填写付款信息后提交；与电脑端发起付款申请相同，提交后结账变为已结账。
      </div>

      <div style={{ marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <Tag color="orange">付款明细（{details.length}）</Tag>
          <Button type="link" size="small" icon={<PlusOutlined />} onClick={() => void openPicker()}>
            选择未结账
          </Button>
        </div>
        {details.length === 0 ? (
          <div className="h5-empty" style={{ padding: 16 }}>
            尚未选择结账数据，请点「选择未结账」
          </div>
        ) : (
          <div className="h5-list" style={{ gap: 8 }}>
            {details.map((d) => (
              <div key={d.key} className="h5-list-card" style={{ padding: 12 }}>
                <div style={{ fontWeight: 600, marginBottom: 6 }}>
                  {d.plateNo || '无车牌'} · {d.vehicleVin || '—'}
                </div>
                <div style={{ fontSize: 12, color: '#666', lineHeight: 1.6 }}>
                  <div>供应商：{d.supplier || '—'}</div>
                  <div>过磅日期：{d.overweightDate || '—'}</div>
                  <div>
                    吨位 {d.tonnage || '—'} · 铁 {d.iron || '—'} · 铝 {d.aluminum || '—'} · 扣铁圈{' '}
                    {d.deductIronRing || '—'}
                  </div>
                  <div>
                    单价 {d.unitPrice || '—'} · 总价 {d.totalPrice || '—'}
                  </div>
                </div>
                <Button type="link" danger size="small" onClick={() => removeDetail(d.key)} style={{ paddingLeft: 0 }}>
                  移除
                </Button>
              </div>
            ))}
          </div>
        )}
        {details.length > 0 ? (
          <div style={{ marginTop: 8, fontSize: 13, color: '#333' }}>
            合计 <b>{summary.totalAmount || '0'}</b> 元 · {summary.vehicleCount} 车 · 总吨位{' '}
            {summary.totalTonnage || '0'}
          </div>
        ) : null}
      </div>

      {needDingtalkOa ? (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          message="合计金额已达 1 万元"
          description="提交后先财务审核，通过后再发起钉钉 OA「资金使用申请（工商银行）」。"
        />
      ) : null}

      <Form form={form} layout="vertical">
        <Form.Item name="date" label="日期" rules={[{ required: true, message: '请填写' }]}>
          <Input type="date" />
        </Form.Item>
        <Form.Item name="applicant" label="申请人" rules={[{ required: true, message: '请填写' }]}>
          <Input placeholder="申请人" />
        </Form.Item>
        <Form.Item name="department" label="部门" rules={[{ required: true }]}>
          <Input disabled />
        </Form.Item>
        <Form.Item name="paymentAccount" label="付款账户" rules={[{ required: true, message: '请选择' }]}>
          <Radio.Group>
            <Radio value="big">大账户</Radio>
            <Radio value="small">小账户</Radio>
          </Radio.Group>
        </Form.Item>
        <Form.Item name="paymentMethod" label="付款方式" rules={[{ required: true, message: '请选择' }]}>
          <Radio.Group>
            <Radio value="cash">现金</Radio>
            <Radio value="bank">电汇</Radio>
            <Radio value="transfer">承兑</Radio>
          </Radio.Group>
        </Form.Item>
        <Form.Item
          name="payeeName1"
          label={
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              收款单位
              <Button
                type="link"
                size="small"
                style={{ padding: 0, height: 'auto' }}
                onClick={(e) => {
                  e.preventDefault();
                  payeeForm.resetFields();
                  setPayeeModalOpen(true);
                }}
              >
                新增收款人
              </Button>
            </span>
          }
        >
          <DictSelect
            dict="payee"
            placeholder="请选择收款单位"
            refreshToken={payeeRefreshToken}
            onChange={(v) => fillPayeeBank(String(v || ''))}
          />
        </Form.Item>
        <Form.Item name="bankName1" label="开户行">
          <Input placeholder="自动带出" readOnly />
        </Form.Item>
        <Form.Item name="bankAccount1" label="银行账号">
          <Input placeholder="银行账号" />
        </Form.Item>
        <Form.Item name="payeeAccount1" label="收款账号">
          <Input placeholder="收款账号" />
        </Form.Item>
        <Form.Item name="paymentReason" label="付款事由">
          <Input.TextArea rows={3} placeholder="请输入付款事由" />
        </Form.Item>
      </Form>

      <Modal
        title="新增收款人"
        open={payeeModalOpen}
        onCancel={() => setPayeeModalOpen(false)}
        onOk={() => void handleCreatePayee()}
        confirmLoading={payeeSaving}
        okText="保存"
        destroyOnClose
      >
        <Form form={payeeForm} layout="vertical">
          <Form.Item name="payeeUnit" label="收款单位" rules={[{ required: true, message: '请填写' }]}>
            <Input placeholder="姓名或单位" />
          </Form.Item>
          <Form.Item name="payeeAccount" label="收款账号" rules={[{ required: true, message: '请填写' }]}>
            <Input placeholder="银行卡号" />
          </Form.Item>
          <Form.Item name="openingBank" label="开户行" rules={[{ required: true, message: '请填写' }]}>
            <Input placeholder="开户银行" />
          </Form.Item>
          <Form.Item name="bankCode" label="银行行号">
            <Input placeholder="选填" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="选择数据（未结账且已填单价）"
        open={pickerOpen}
        onCancel={() => setPickerOpen(false)}
        onOk={confirmPicker}
        okText={`加入${pickerSelected.length ? `(${pickerSelected.length})` : ''}`}
        destroyOnClose
        styles={{ body: { maxHeight: '60vh', overflowY: 'auto' } }}
      >
        {pickerLoading ? (
          <div className="h5-empty">加载中...</div>
        ) : pickerRows.length === 0 ? (
          <div className="h5-empty">暂无可选未结账数据（需已填单价）</div>
        ) : (
          <Space direction="vertical" style={{ width: '100%' }} size={8}>
            <Input
              allowClear
              placeholder="按供应商 / 车牌 / 编号筛选（同人多车）"
              value={pickerSupplierKw}
              onChange={(e) => setPickerSupplierKw(e.target.value)}
            />
            <Checkbox
              checked={
                filteredPickerRows.length > 0 &&
                filteredPickerRows.every((r) => pickerSelected.includes(r.id))
              }
              indeterminate={
                filteredPickerRows.some((r) => pickerSelected.includes(r.id)) &&
                !filteredPickerRows.every((r) => pickerSelected.includes(r.id))
              }
              onChange={(e) =>
                setPickerSelected(
                  e.target.checked
                    ? Array.from(new Set([...pickerSelected, ...filteredPickerRows.map((r) => r.id)]))
                    : pickerSelected.filter((id) => !filteredPickerRows.some((r) => r.id === id)),
                )
              }
            >
              全选筛选结果（{filteredPickerRows.length}）
            </Checkbox>
            {pickerGroups.map(([supplier, rows]) => (
              <div key={supplier} style={{ width: '100%' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    margin: '4px 0',
                    fontWeight: 600,
                    fontSize: 13,
                  }}
                >
                  <span>
                    {supplier}（{rows.length} 车）
                  </span>
                  <Button type="link" size="small" onClick={() => selectSupplierAll(rows)}>
                    此人全选
                  </Button>
                </div>
                {rows.map((r) => (
                  <Checkbox
                    key={r.dataId || r.id}
                    checked={pickerSelected.includes(r.id)}
                    onChange={() =>
                      setPickerSelected((prev) =>
                        prev.includes(r.id) ? prev.filter((x) => x !== r.id) : [...prev, r.id],
                      )
                    }
                    style={{ alignItems: 'flex-start', width: '100%', marginBottom: 6 }}
                  >
                    <div>
                      <div>
                        {r.plateNumber || '无车牌'} · {r.code || '—'}
                      </div>
                      <div style={{ fontSize: 12, color: '#888' }}>
                        铁 {String(r.iron ?? '—')} · 铝 {String(r.aluminum ?? '—')} · 单价{' '}
                        {String(r.unitPrice ?? '—')} · 总价 {String(r.totalPrice ?? '—')}
                      </div>
                    </div>
                  </Checkbox>
                ))}
              </div>
            ))}
          </Space>
        )}
      </Modal>
    </H5FormPage>
  );
}
