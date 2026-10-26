import { useEffect, useMemo, useState } from 'react';
import { DatePicker, Form, Input, InputNumber, Select, message } from 'antd';
import dayjs from 'dayjs';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { appendBizDataLog } from '@/api/bizRecordMeta';
import { getStoredUser } from '@/config/apps';
import {
  addLocalBizRow,
  formatBizDateTime,
  getLocalBizRows,
  upsertLocalBizRow,
} from '@/utils/localBizStore';
import H5FormPage from '@app/components/H5FormPage';
import { h5BackToList } from '@app/utils/h5Nav';

const BIZ_KEY = 'scrapped-vehicle';
const LIST = '/production/scrapped-vehicle';
const yesNo = [
  { value: '是', label: '是' },
  { value: '否', label: '否' },
];

type Item = {
  id: number;
  dataId?: string;
  entryCode: string;
  negotiation: string;
  weighDate: string;
  netWeight: number | string;
  supplier: string;
  vehicleType: string;
  vehicleModel: string;
  weighmaster: string;
  flatten: string;
  operation: string;
  bLevel: string;
  remark: string;
  submitter: string;
  submitTime: string;
  updateTime: string;
  [k: string]: unknown;
};

export default function H5ScrappedVehicleFormPage() {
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
        weighDate: editing.weighDate ? dayjs(editing.weighDate) : dayjs(),
        negotiation: editing.negotiation || '议价',
        flatten: editing.flatten || '否',
        operation: editing.operation || '否',
        bLevel: editing.bLevel || '否',
      });
    } else if (!isEdit) {
      form.setFieldsValue({
        weighDate: dayjs(),
        negotiation: '议价',
        flatten: '否',
        operation: '否',
        bLevel: '否',
      });
    }
  }, [editing, isEdit, form]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      const user = getStoredUser();
      const now = formatBizDateTime();
      const operator = user.nickname || user.username || '系统';
      const payload = {
        entryCode: values.entryCode || editing?.entryCode || `RK${Date.now()}`,
        negotiation: values.negotiation || '',
        weighDate: values.weighDate ? dayjs(values.weighDate).format('YYYY-MM-DD') : '',
        netWeight: values.netWeight ?? '',
        supplier: values.supplier || '',
        vehicleType: values.vehicleType || '',
        vehicleModel: values.vehicleModel || '',
        weighmaster: values.weighmaster || '',
        flatten: values.flatten || '',
        operation: values.operation || '',
        bLevel: values.bLevel || '',
        remark: values.remark || '',
        submitter: editing?.submitter || operator,
        submitTime: editing?.submitTime || now,
        updateTime: now,
      };
      let saved: Item;
      if (editing) {
        saved = upsertLocalBizRow<Item>(BIZ_KEY, { ...editing, ...payload });
        message.success('修改成功');
      } else {
        saved = addLocalBizRow<Item>(BIZ_KEY, payload as Item);
        message.success('添加成功');
      }
      void appendBizDataLog(BIZ_KEY, saved.dataId || String(saved.id), {
        action: editing ? '更新' : '创建',
        summary: `${editing ? '更新' : '创建'}报废车辆：${saved.entryCode}`,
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
        <Form.Item name="entryCode" label="入场编号" rules={[{ required: true, message: '请填写' }]}>
          <Input />
        </Form.Item>
        <Form.Item name="negotiation" label="销户/议价">
          <Select
            options={[
              { value: '议价', label: '议价' },
              { value: '销户', label: '销户' },
            ]}
          />
        </Form.Item>
        <Form.Item name="weighDate" label="过磅日期" rules={[{ required: true, message: '请选择' }]}>
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="netWeight" label="净重">
          <InputNumber style={{ width: '100%' }} min={0} step={0.01} />
        </Form.Item>
        <Form.Item name="supplier" label="供应商">
          <Input />
        </Form.Item>
        <Form.Item name="vehicleType" label="车辆类型">
          <Input />
        </Form.Item>
        <Form.Item name="vehicleModel" label="车辆型号">
          <Input />
        </Form.Item>
        <Form.Item name="weighmaster" label="司磅员">
          <Input />
        </Form.Item>
        <Form.Item name="flatten" label="压扁">
          <Select options={yesNo} />
        </Form.Item>
        <Form.Item name="operation" label="营运">
          <Select options={yesNo} />
        </Form.Item>
        <Form.Item name="bLevel" label="B级">
          <Select options={yesNo} />
        </Form.Item>
        <Form.Item name="remark" label="备注">
          <Input.TextArea rows={2} />
        </Form.Item>
      </Form>
    </H5FormPage>
  );
}
