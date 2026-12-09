import { useEffect, useMemo, useState } from 'react';
import { DatePicker, Form, Input, InputNumber, message } from 'antd';
import dayjs from 'dayjs';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { appendBizDataLog } from '@/api/bizRecordMeta';
import MobileSearchSelect from '@/components/MobileSearchSelect';
import { getStoredUser } from '@/config/apps';
import {
  addLocalBizRow,
  flushBizLocalServerSync,
  formatBizDateTime,
  getLocalBizRows,
  upsertLocalBizRow,
} from '@/utils/localBizStore';
import H5FormPage from '@app/components/H5FormPage';
import { h5BackToList } from '@app/utils/h5Nav';

const BIZ_KEY = 'finished-product-ledger';
const LIST = '/sales/finished-product-ledger';

type Item = {
  id: number;
  dataId?: string;
  code: string;
  deliveryDate: string;
  carNo: string;
  productName: string;
  model: string;
  netWeight: number;
  unitPrice: number;
  totalPrice: number;
  customer: string;
  paymentStatus: string;
  submitter?: string;
  submitTime: string;
  updateTime: string;
};

export default function H5FinishedProductLedgerFormPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const id = Number(searchParams.get('id'));
  const isEdit = Number.isFinite(id) && id > 0;
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const editing = useMemo(
    () => (isEdit ? getLocalBizRows<Item>(BIZ_KEY).find((r) => r.id === id) || null : null),
    [isEdit, id],
  );

  useEffect(() => {
    if (editing) {
      form.setFieldsValue({
        ...editing,
        deliveryDate: editing.deliveryDate ? dayjs(editing.deliveryDate) : dayjs(),
        paymentStatus: editing.paymentStatus || '未付款',
      });
    } else if (!isEdit) {
      form.setFieldsValue({
        deliveryDate: dayjs(),
        paymentStatus: '未付款',
        netWeight: 0,
        unitPrice: 0,
        totalPrice: 0,
      });
    }
  }, [editing, isEdit, form]);

  const recalc = () => {
    const net = Number(form.getFieldValue('netWeight')) || 0;
    const price = Number(form.getFieldValue('unitPrice')) || 0;
    form.setFieldsValue({ totalPrice: Math.round(net * price * 100) / 100 });
  };

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      const user = getStoredUser();
      const now = formatBizDateTime();
      const operator = user.nickname || user.username || '系统';
      const payload = {
        code: values.code || editing?.code || `CP${Date.now()}`,
        deliveryDate: values.deliveryDate ? dayjs(values.deliveryDate).format('YYYY-MM-DD') : '',
        carNo: values.carNo || '',
        productName: values.productName || '',
        model: values.model || '',
        netWeight: Number(values.netWeight) || 0,
        unitPrice: Number(values.unitPrice) || 0,
        totalPrice: Number(values.totalPrice) || 0,
        customer: values.customer || '',
        paymentStatus: values.paymentStatus || '',
        submitter: editing?.submitter || operator,
        submitTime: editing?.submitTime || now,
        updateTime: now,
      };
      let saved: Item;
      if (editing) {
        saved = upsertLocalBizRow<Item>(BIZ_KEY, { ...editing, ...payload });
      } else {
        saved = addLocalBizRow<Item>(BIZ_KEY, payload as Item);
      }
      const synced = await flushBizLocalServerSync(BIZ_KEY, [saved]);
      if (synced) {
        message.success(editing ? '修改成功' : '添加成功');
      } else {
        message.warning('已保存在本机，但同步服务器失败，其他端暂时看不到，请检查网络后重试');
      }
      void appendBizDataLog(BIZ_KEY, saved.dataId || String(saved.id), {
        action: editing ? '更新' : '创建',
        summary: `${editing ? '更新' : '创建'}成品台账：${saved.code}`,
        operatorName: operator,
      });
      h5BackToList(navigate, LIST);
    } catch {
      //
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <H5FormPage submitText={isEdit ? '保存' : '提交'} submitting={submitting} onSubmit={() => void handleSubmit()}>
      <Form form={form} layout="vertical">
        <Form.Item name="code" label="编号">
          <Input placeholder="留空自动生成" disabled={isEdit} />
        </Form.Item>
        <Form.Item name="deliveryDate" label="出货日期" rules={[{ required: true, message: '请选择' }]}>
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="carNo" label="车号">
          <Input />
        </Form.Item>
        <Form.Item name="productName" label="品名" rules={[{ required: true, message: '请填写' }]}>
          <Input />
        </Form.Item>
        <Form.Item name="model" label="型号">
          <Input />
        </Form.Item>
        <Form.Item name="customer" label="客户">
          <Input />
        </Form.Item>
        <Form.Item name="netWeight" label="净重">
          <InputNumber style={{ width: '100%' }} min={0} step={0.01} onChange={recalc} />
        </Form.Item>
        <Form.Item name="unitPrice" label="单价">
          <InputNumber style={{ width: '100%' }} min={0} step={0.01} onChange={recalc} />
        </Form.Item>
        <Form.Item name="totalPrice" label="总价">
          <InputNumber style={{ width: '100%' }} min={0} step={0.01} />
        </Form.Item>
        <Form.Item name="paymentStatus" label="付款状态">
          <MobileSearchSelect
            options={[
              { value: '未付款', label: '未付款' },
              { value: '已付款', label: '已付款' },
              { value: '部分付款', label: '部分付款' },
            ]}
          />
        </Form.Item>
      </Form>
    </H5FormPage>
  );
}
